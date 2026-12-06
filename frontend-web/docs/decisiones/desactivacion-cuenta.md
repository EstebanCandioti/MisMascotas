# Desactivación de cuenta web — WEB-AUT-03 y WEB-AUT-04

## Decisión de alcance

Esteban aprobó incluir la desactivación en el MVP. WEB-AUT-03 queda resuelto y habilita WEB-AUT-04.
La opción se ubica en Configuración, debajo de Cerrar sesión. La interfaz de pagos se aborda en WEB-PAG-02.

## Confirmación y consecuencias

Se exige escribir exactamente `desactivar`, en minúsculas y sin espacios adicionales.
Se informa que se cierran todas las sesiones, se cancelan renovaciones automáticas, se conservan datos,
mascotas, historial, pagos y períodos abonados, y no se generan reembolsos. No se ofrece reactivación web.
La falta de pantalla de pagos no elimina las comprobaciones que ya realiza el backend.

## Arquitectura

- `features/account/api.ts`: DELETE autenticado a `/usuario/me`, sin ID ni cuerpo.
- `features/account/use-desactivar-cuenta.ts`: petición, exclusión de duplicados y errores. Sin reintentos automáticos propios.
- `features/account/desactivar-cuenta-dialog.tsx`: confirmación controlada y modal nativo con `showModal`.
- Configuración abre el diálogo y lo desmonta al cancelar.
- `AuthContext` reutiliza una limpieza local de autenticación para logout y desactivación. Solo después del éxito de DELETE muestra el aviso de cuenta desactivada; no ejecuta otro logout remoto.

El modal mantiene el fondo inerte y bloquea sus controles y Escape durante el envío. No existe cancelación por clic fuera.
Este bloqueo no detiene solicitudes previamente enviadas ni afecta otras pestañas. Las respuestas tardías de perfil y expiración no deben sobrescribir la finalización local.

## Respuestas y límites

- 204: limpiar únicamente las claves de autenticación y su estado React; salir del área privada y mostrar el aviso de éxito en login.
- 409: cuenta activa; podrían haberse cancelado algunas renovaciones. Conservar sesión y permitir reintentar.
- Error de conexión: resultado desconocido; no afirmar éxito ni asegurar que la cuenta sigue activa.
- 401: aplica el manejo de sesión del cliente HTTP. No equivale a confirmar la desactivación.
- 500: informar fallo y permitir reintento explícito.

El cliente HTTP compartido conserva su renovación y único reintento ante 401. El hook no agrega otros reintentos.
Referencia: `D:/AAAIES/PP 2/docs/desactivacion_cuenta_api.md`.

## Verificación

Pruebas locales con HTTP simulado para palabra exacta, cancelación, bloqueo, duplicados, 204, 409,
500, conexión perdida, limpieza selectiva y respuestas tardías. La capa modal nativa y su foco deben
comprobarse también en navegador. La desactivación real de una cuenta QA y la revocación en otros dispositivos
requieren una cuenta descartable; las pruebas locales no contactan al backend ni a Mercado Pago.


## WEB-AUT-04: cierre pendiente de QA real

La interfaz está integrada. Las pruebas simuladas no reemplazan las siguientes comprobaciones:

| Caso | Preparación | Resultado esperado | Estado |
| --- | --- | --- | --- |
| Free | Cuenta exclusiva, con datos privados | 204, vuelta al login, sin tokens ni datos privados | Pendiente |
| Premium | Cuenta exclusiva y suscripción QA | 204 después de confirmar cancelación; sin reembolso | Pendiente |
| Misma cuenta en dos sesiones | Dos navegadores/perfiles independientes | La otra sesión recibe 401 y su refresh no recupera acceso; sin bucles | Pendiente |
| Cuenta ajena | Otra cuenta iniciada en un perfil independiente | Mantiene consultas protegidas y renovación | Pendiente |
| Rechazo MP | Preparación segura del proveedor QA | 409, mensaje y reintento; sesión conservada | Pendiente de preparación |
| Fallo local | Fallo controlado en QA con rollback | 500, sin éxito ni limpieza prematura; reintento | Pendiente de preparación |

Esteban confirmó que dispone de cuentas descartables Free y Premium. Falta preparar los rechazos 409 y 500.
No se cambian servicios backend ni se fuerzan errores en cuentas reales desde el front.
El árbol privado se desmonta al cambiar a sesión anónima: sus controladores no se reutilizan para otra cuenta.
