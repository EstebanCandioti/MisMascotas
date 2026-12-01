# Desactivación de cuentas y revocación de sesiones

## Estado del desarrollo

SES-01 define el contrato de desactivación. SES-02 agrega la versión de sesión a la cuenta.
El endpoint y los controles de tokens todavía no están implementados en esta etapa.

| Tarea | Resultado verificable | Estado |
| --- | --- | --- |
| SES-01 | Contrato de desactivación y reactivación documentado | Completa |
| SES-02 | Campo y migración con conservación de datos y pruebas PostgreSQL | Completa |
| SES-03 | Versión en JWT de acceso y preautenticación, y validación en 2FA | Pendiente |
| SES-04 | Filtro rechaza cuentas inactivas y versiones anteriores | Pendiente |
| SES-05 | Refresh valida la cuenta y se coordina con la desactivación | Pendiente |
| SES-06 | Desactivación, incremento de versión y revocaciones en una transacción | Pendiente |
| SES-07 | Endpoint propio de desactivación y pruebas HTTP | Pendiente |
| SES-08 | Reactivación rechaza credenciales anteriores y admite login nuevo | Pendiente |
| SES-09 | Carreras reales entre desactivación, refresh y 2FA | Pendiente |
| SES-10 | Postman, documentación y regresión completa | Pendiente |

## SES-01 Contrato definido

### Desactivar la propia cuenta

```http
DELETE /usuario/me
Authorization: Bearer <accessToken>
```

- No recibe cuerpo ni un identificador de usuario. La identidad se obtiene de la sesión autenticada.
- No agrega parámetros para seleccionar otra cuenta. Cualquier dato adicional recibido no puede modificar la identidad del actor.
- Requiere cuenta activa y JWT de acceso válido con la versión actual; no acepta un token de preautenticación ni un refresh como Bearer.
- Está disponible para Free y Premium.
- Devuelve `204 No Content`, sin JSON ni credenciales nuevas, una vez confirmada la transacción.
- Es una desactivación lógica. Conserva la cuenta y los datos relacionados; no elimina mascotas, historial ni registros de autenticación.

Al completar SES-06 y SES-07, una sola transacción debe:

1. Bloquear la cuenta para coordinarse con las operaciones que crean o renuevan sesiones.
2. Cambiar `activo` a `false` e incrementar `versionSesion` una vez por transición activa a inactiva.
3. Revocar todos sus refresh tokens todavía no revocados, de todas las sesiones, conservando las filas históricas.
4. Invalidar todos sus códigos 2FA disponibles, sin marcarlos como verificados con éxito.
5. Encolar la auditoría `DEACTIVATE` con el mecanismo existente, sin incluir contraseñas, códigos ni tokens.

Si falla cualquiera de estos pasos, se revierte toda la operación. La llamada no devuelve un éxito parcial.
La comprobación del estado y el incremento se harán dentro de la transacción, no solo en el filtro.

### Errores y repetición

Se mantiene el formato `ErrorResponse`: `codigo`, `mensaje` y `timestamp`.

| Situación | Respuesta prevista | Efecto |
| --- | --- | --- |
| Credencial ausente, inválida, vencida, de preautenticación o de versión anterior | 401 con `NO_AUTENTICADO` | No desactivar otra vez ni escribir tokens |
| Cuenta inexistente o ya inactiva al validar la sesión | 401 con `NO_AUTENTICADO` | Sin cambios |
| Error inesperado al guardar la desactivación | 500 con `ERROR_INTERNO` | Rollback de estado, versión, tokens, códigos y auditoría pendiente |

El mensaje de autenticación será genérico, siguiendo el tratamiento de seguridad existente.
Para errores internos se conserva `Ocurrio un error inesperado`.
Los errores producidos en el filtro deben resolverse en la capa de seguridad; no se supone que lleguen a `GlobalExceptionHandler`.

Una segunda petición con el token anterior recibe 401. Esto no impide que la operación sea idempotente en sus efectos:
una cuenta ya inactiva no vuelve a incrementar su versión. Si dos peticiones pasan el filtro antes de la desactivación,
el servicio vuelve a comprobar la cuenta bajo bloqueo y la segunda rechaza la operación sin escrituras.

### Reactivación y alcance

Reactivar no revive ninguna sesión anterior. La versión incrementada se conserva, los refresh siguen revocados y los códigos 2FA invalidados siguen inutilizables.
El usuario debe iniciar sesión y completar un 2FA nuevo. Un token de preautenticación anterior tampoco debe servir para confirmar un código nuevo.
No se crea una ruta pública de reactivación en este módulo; SES-08 comprobará la regla mediante preparación controlada de la cuenta.

El contrato diferencia esta operación de `POST /auth/logout`, que revoca solamente el refresh recibido.
Regla acordada por el usuario el 1 de diciembre de 2026: **desactivar la cuenta cancela automáticamente la renovación en Mercado Pago**. No se exige una cancelación manual previa.

La integración reutilizará la cancelación existente y su confirmación remota; no rehace el ciclo de pagos recurrentes. Se conservan los pagos y las fechas de cobertura ya abonada, sin reembolsos automáticos.
La respuesta de desactivación completada no puede afirmar una cancelación que Mercado Pago no confirmó.

Esta regla todavía requiere implementación. PAG-02 definirá la recuperación cuando MP no responda o la cancelación remota se confirme y luego falle el cierre local; PAG-03 conectará ambas operaciones y PAG-04 verificará los casos.
Mercado Pago y PostgreSQL no comparten una transacción: las llamadas remotas se mantienen fuera de la transacción local, como en el servicio existente. SES-06 conserva la atomicidad de los cambios locales.
No se habilita SES-07 como una operación completa hasta integrar y verificar esta regla.

## SES-02 Base persistente

| Elemento | Definición |
| --- | --- |
| Entidad | `Usuario.versionSesion` de tipo `long`, inicializado en `0L` |
| Columna | `public.usuario.version_sesion`, `bigint NOT NULL DEFAULT 0` |
| Restricción | `ck_usuario_version_sesion_no_negativa`, valor mayor o igual a cero |
| Migración | `V15__version_sesion_usuario.sql` |
| Visibilidad | Dato interno; no se agrega a requests ni respuestas de perfil |

El contador representa una generación de credenciales, no un contador de inicios de sesión ni la versión de bloqueo optimista de JPA.
No lleva `@Version`. Se incrementará al desactivar, no al renovar el refresh, iniciar sesión o reactivar.
No necesita un índice adicional: se consulta junto a la cuenta que ya se obtiene por su identidad.

La migración asigna cero tanto a cuentas activas como inactivas existentes. Conserva sus demás datos, los códigos y los refresh,
sin revocarlos ni emitir nuevos. No modifica las migraciones anteriores ni el snapshot B9 usado como punto de partida de la imagen QA.
Las instalaciones nuevas y los volúmenes existentes reciben V15 mediante Flyway.

SES-02 por sí sola no cambia la aceptación de credenciales ni exige volver a iniciar sesión.
Cuando se integren SES-03 y SES-04, se rechazarán los JWT sin la versión y los de versión distinta a la actual;
no se interpretará la ausencia del campo como cero. Esa puesta en servicio requerirá un nuevo login para los JWT antiguos.

## Pruebas y cierre de SES-01 y SES-02

- Revisar que la ruta propia no permita elegir otra cuenta y que los errores y la reactivación estén definidos.
- Migrar una base V14 con cuentas activas e inactivas, mascotas e historial: inicializar las versiones en cero y conservar los datos.
- Conservar códigos 2FA y refresh activos y revocados durante la migración.
- Inicializar una base vacía, verificar las altas sin valor explícito y aceptar valores `bigint` mayores al límite de un entero de 32 bits.
- Rechazar `null` y valores negativos sin modificar la cuenta.
- Repetir el arranque sin reinicializar una versión incrementada.
- Comprobar guardado y lectura mediante JPA y mantener los contratos HTTP existentes.

Los casos se incorporan a `MigracionesPostgresIT` y `UsuarioPremiumPostgresIT`, ya incluidos en CI.
Las pruebas de rechazo por cuenta inactiva y de revocación corresponden a las tareas siguientes; no se dan por aprobadas con esta migración.

### Resultado de la verificación de SES-01 y SES-02

- Ejecución focalizada: 34 pruebas aprobadas, sin fallos ni omisiones.
- Regresión completa con la selección de CI: 901 pruebas aprobadas, sin fallos ni omisiones. Incluye las 34 anteriores.
- Cuatro casos nuevos: tres de migración SQL/Flyway y uno de persistencia JPA, todos con PostgreSQL 17.6 real.
- Se verificaron la actualización desde V14, la instalación vacía, la conservación de datos y tokens, las restricciones y las versiones mayores a 32 bits.
- Las pruebas HTTP existentes de login, 2FA, renovación y perfil mantienen sus contratos. No hay un endpoint nuevo para ejecutar en Postman todavía.
- La primera ejecución detectó un recurso V10 antiguo en `target/test-classes`; una compilación limpia eliminó ese artefacto y las ejecuciones posteriores terminaron correctamente, sin cambiar el criterio de la prueba.
