# Desactivación de la cuenta propia

## Solicitud

```http
DELETE /usuario/me
Authorization: Bearer <accessToken>
```

No necesita cuerpo ni ID de usuario. La identidad y `versionSesion` se toman del principal que creó el filtro después de verificar el JWT y la cuenta actual. Un ID enviado por cuerpo o query no permite elegir otra cuenta. Está disponible para Free y Premium.

## Qué hace

Un mandato es la autorización de MP para realizar próximos cobros.

1. Comprueba que la cuenta siga activa y pertenezca a la versión autenticada.
2. Revisa todas sus suscripciones con identificador remoto, incluidas las canceladas anteriormente, pendientes o reemplazadas. Reutiliza la consulta y cancelación de Mercado Pago y valida ID y referencia externa.
3. Confirma la cancelación con un GET. Si el PUT pierde la respuesta, consulta igualmente el estado: un timeout no demuestra que la operación haya fallado. Si MP ya informa cancelación, no repite el PUT.
4. En una transacción local, bloquea la cuenta y vuelve a consultar los mandatos. Si apareció otra suscripción o cambió su ID mientras se consultaba MP, rechaza el cierre para poder reintentar.
5. Desactiva, incrementa la versión, revoca todos los refresh, invalida los códigos pendientes y encola `DEACTIVATE`, como define SES-06.

Las llamadas a MP ocurren fuera de transacciones SQL. La cancelación remota y la desactivación local no comparten una transacción.

Una cuenta sin suscripciones puede desactivarse directamente. Un pendiente sin ID remoto requiere conciliación: podría existir una creación remota cuya respuesta se perdió. No se anuncia desactivación completa si esa situación no está resuelta. Un registro histórico local `CANCELADA` sin ID remoto no representa un mandato conocido y no exige una llamada al proveedor.

La cancelación por desactivación admite comprobar y cancelar mandatos `pending`, `authorized` y `paused`, siempre con confirmación posterior. El endpoint manual de cancelación conserva su matriz anterior: esta ampliación pertenece al flujo interno de desactivación.

## Respuestas

| HTTP | Código / cuerpo | Significado |
| --- | --- | --- |
| 204 | Sin cuerpo | Mandatos confirmados y desactivación local confirmada. |
| 401 | `NO_AUTENTICADO` | Sin credencial válida, preautenticación, cuenta inactiva/inexistente o versión anterior. |
| 409 | `DESACTIVACION_NO_CONFIRMADA` | No se confirmó la cancelación de todos los mandatos, falta conciliación o apareció un alta concurrente. La cuenta permanece activa. |
| 500 | `ERROR_INTERNO` | Falló el cierre local. Estado, versión, refresh, códigos y auditoría de la desactivación se revierten. |

Los errores conservan `codigo`, `mensaje` y `timestamp`.

```json
{
  "codigo": "DESACTIVACION_NO_CONFIRMADA",
  "mensaje": "No se pudo confirmar la cancelación de todas las renovaciones. La cuenta sigue activa; volvé a intentar",
  "timestamp": "2026-12-01T20:00:00Z"
}
```

## Reintentos y conservación de datos

- Si MP no confirma, se puede reintentar con la sesión que sigue vigente.
- Si algunos mandatos se cancelaron antes de que falle otro, esos mandatos permanecen cancelados; la cuenta sigue activa. El siguiente intento reconoce lo realizado y continúa.
- Si MP confirmó y luego falla el cierre local de la suscripción o de la cuenta, no se vuelve a habilitar el mandato remoto. El reintento consulta y completa lo pendiente sin repetir una cancelación confirmada.
- Repetir el DELETE después de una desactivación exitosa con el token anterior devuelve 401. No hay otro incremento ni otra auditoría de desactivación.
- Pagos y fechas de cobertura abonada se conservan; no hay reembolsos automáticos. La desactivación es lógica y conserva mascotas e historial.
- Reactivar conserva la versión incrementada y los refresh revocados. Hace falta login y 2FA nuevos. No se agrega un endpoint público de reactivación.

## Coordinación con las altas y otras escrituras

Las reservas y reemplazos de suscripción exigen una cuenta activa bajo bloqueo. El cierre local verifica las referencias remotas nuevamente bajo ese mismo bloqueo. No puede completar si otra alta quedó pendiente mientras se consultaba MP; tampoco se puede reservar después de que la cuenta esté inactiva.

`Usuario` usa `@DynamicUpdate`: una actualización de Premium guarda solamente los campos modificados. Esto evita que un vencimiento que conserve una copia JPA anterior restaure `activo=true` o una versión vieja. Una prueba con el servicio real de vencimientos reproduce ese caso y verifica su corrección.

## Tiempos de espera

Por cada solicitud a MP:

- Conexión: `mercadopago.connection-timeout-ms`, 5000 ms por defecto.
- Lectura: `mercadopago.read-timeout-ms`, 15000 ms por defecto.

Pueden configurarse con `MERCADOPAGO_CONNECTION_TIMEOUT_MS` y `MERCADOPAGO_READ_TIMEOUT_MS`. Deben ser positivos. Son límites por llamada, no por toda la desactivación; pueden existir varias consultas para confirmar los mandatos. Una prueba HTTP local con respuesta demorada comprueba el vencimiento real del tiempo de lectura.

## QA y pruebas

- Unitarias: cancelación interna por estado remoto y conservación del contrato manual; validación de tiempos de espera.
- HTTP/PostgreSQL: endpoint propio, cuerpo y query ajenos, Free/Premium manual, autenticación, todos los mandatos, pagos y vigencia, timeouts, identidad remota, datos faltantes, cancelaciones parciales y rollback/reintento.
- Concurrencia: reserva aparecida durante MP, generación del JWT que cambió después del filtro y actualización posterior de Premium. Se conservan SES-08/09 y sus carreras reales de sesiones.
- Postman: colección `MisMascotas Cuentas y Sesiones.postman_collection.json`, con dos cuentas nuevas y códigos obtenidos de Mailpit. Verifica corte de todas las sesiones de A, aislamiento de B y cierre final de B. No usa credenciales del entorno.
- Los errores de MP y las carreras se reproducen en PostgreSQL descartable con proveedor simulado. No se depende de una falla real de MP para cubrirlos.

La prueba anterior contra MP real confirmó `YA_CANCELADA` sin cambiar pagos/vigencia ni duplicar auditoría. Esa corrida verificó la repetición de una cancelación ya realizada; no representa una nueva transición desde una suscripción autorizada.

Resultado del cierre: regresión completa de 1007 pruebas sin fallos ni omisiones; colección QA ejecutada con 27 solicitudes y 47 aserciones aprobadas. Revocaciones y auditorías comprobadas después por SQL. Detalle por tipo de prueba y límites de la verificación remota en `control_sesiones.md`.
