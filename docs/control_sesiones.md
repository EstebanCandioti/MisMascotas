# Desactivación de cuentas y revocación de sesiones

## Estado del desarrollo

SES-01 define el contrato de desactivación y SES-02 agrega la versión de sesión a la cuenta.
SES-03 incluye esa versión en los JWT y la exige al verificar el 2FA.
SES-04 valida la cuenta en el filtro y SES-05 protege la renovación del refresh.
SES-06 implementa el servicio interno de desactivación y revocación total. SES-08/09 verifican reactivación y carreras.
SES-07 conecta el endpoint propio con la cancelación confirmada de MP. SES-10 incorpora la colección de QA y registra sus resultados.

| Tarea | Resultado verificable | Estado |
| --- | --- | --- |
| SES-01 | Contrato de desactivación y reactivación documentado | Completa |
| SES-02 | Campo y migración con conservación de datos y pruebas PostgreSQL | Completa |
| SES-03 | Versión en JWT de acceso y preautenticación, y validación en 2FA | Completa |
| SES-04 | Filtro rechaza cuentas inactivas y versiones anteriores | Completa |
| SES-05 | Refresh valida la cuenta y se coordina con la desactivación | Completa |
| SES-06 | Desactivación, incremento de versión y revocaciones en una transacción | Completa |
| SES-07 | Endpoint propio de desactivación y pruebas HTTP | Completa |
| SES-08 | Reactivación rechaza credenciales anteriores y admite login nuevo | Completa |
| SES-09 | Carreras reales entre desactivación, refresh y 2FA | Completa |
| SES-10 | Postman, documentación y regresión completa | Completa |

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

## SES-03 Versión firmada y verificación del 2FA

### Contrato

- Ambos JWT incluyen el claim `versionSesion`: entero no negativo de 64 bits, tomado de la cuenta. El valor cero es válido; un campo ausente no equivale a cero.
- Se conservan `sub`, `idUsuario`, `pre_auth`, la firma HS256 y las duraciones actuales. Las respuestas HTTP no agregan campos.
- La preautenticación se lee una sola vez: identidad y versión provienen del mismo JWT con firma, vencimiento y tipo válidos. No se acepta un access token como preautenticación.
- Ausencia, tipo incorrecto, número negativo o versión distinta a la cuenta rechazan la verificación con `401 / NO_AUTENTICADO`, mensaje `Credenciales invalidas`. Una versión futura también se rechaza.
- Los JWT de preautenticación emitidos antes de SES-03 requieren iniciar sesión de nuevo. No se modifica la clave de firma ni se revocan refresh por este cambio.

### Transacciones y permisos

La reserva independiente exige cuenta activa y versión coincidente antes de consultar o modificar el código. La transacción de sesión repite esa condición antes del consumo, refresh y auditoría. El reenvío por código vencido también conserva la versión esperada; un token anterior no puede emitir ni invalidar códigos nuevos.

La comprobación de cuenta activa y versión está en el `WHERE` de la consulta bloqueada de PostgreSQL (`findActivoPorIdYVersionConBloqueo`). Comparar únicamente una entidad JPA no alcanza: con el contexto de persistencia de la petición, Hibernate puede conservar la cuenta cargada en la fase anterior. El predicado SQL evita aceptar esa copia desactualizada y mantiene el orden de bloqueos: cuenta y luego código.

Si la versión ya era incorrecta antes de reservar, no se gasta ningún intento. Si cambia después de confirmar una reserva, se rechaza la sesión y queda gastada esa reserva, como en los fallos de creación de sesión. Se conservan el quinto acierto, el máximo de cinco reservas y el rollback del consumo y la sesión.

### Alcance al cerrar SES-03

Los access tokens emitidos por el 2FA o el refresh ya contienen la versión. Su comparación en las rutas protegidas corresponde a SES-04; SES-03 no completa la revocación general de accesos. SES-05 conserva pendiente la validación del refresh y SES-06/07, la desactivación. No se agrega una ruta de reactivación.

### Pruebas

- Unitarias con JWT reales firmados: valor cero, distinto de cero, mayor a 32 bits y máximo de 64 bits; lectura estricta, tipo, firma, vencimiento y duración.
- HTTP con Testcontainers y PostgreSQL 17.6: versión actual aceptada, anterior/ausente/futura rechazadas, sin consumir códigos ni crear sesión o auditoría. La preparación controlada de reactivación comprueba que un código nuevo no admite la autorización anterior.
- Integración transaccional: cambio de versión entre reserva y consumo, también dentro de una petición HTTP con actualización confirmada desde otra conexión; conserva la reserva y rechaza la sesión.
- Reenvío por vencimiento: una versión anterior no genera correos ni modifica códigos.

Las clases `JwtServiceTests` y `VerificacionDosFactoresPostgresIT` quedan incluidas en la selección de pruebas existente de CI.

### Resultado de la verificación de SES-03

- Ejecución focalizada: 53 pruebas aprobadas, sin fallos ni omisiones; incluidas en la regresión.
- Regresión completa con la selección de CI y compilación limpia: 922 pruebas aprobadas, sin fallos, errores ni omisiones.
- Casos nuevos: 13 unitarios de JWT y 8 de HTTP/transacciones con PostgreSQL 17.6 real. Incluyen el máximo de 64 bits y la compatibilidad de emisión durante el refresh.
- La prueba del cambio de versión entre ambas fases HTTP detectó inicialmente un 200 incorrecto por la cuenta conservada en memoria. Al agregar el predicado SQL de cuenta activa y versión, devuelve 401 y no crea sesión. La prueba queda en la regresión.
- Se conserva el quinto acierto, el máximo de cinco reservas, el consumo atómico con la sesión y el rollback ante fallos de persistencia.
- No hay nuevas rutas, cambios de DTO ni migración adicional. La aceptación del access token en el filtro se verificará en SES-04.

Para repetir las pruebas focalizadas desde `backend`, con Docker activo y la configuración de pruebas:

```powershell
$env:SPRING_PROFILES_ACTIVE = "ci"
$env:SPRING_CONFIG_LOCATION = "classpath:/"
./mvnw.cmd -B -ntp '-Dtest=JwtServiceTests,VerificacionDosFactoresPostgresIT,LimitesDosFactoresPostgresIT' test
```

## SES-04 Cuenta y versión en el filtro JWT

Para autenticar una petición protegida, `JwtFilter` exige:

1. JWT de acceso con firma válida, vencimiento futuro, email, ID de usuario y versión entera no negativa.
2. Que sea un token de acceso: un token de preautenticación sigue sin servir como Bearer en esas rutas.
3. Una cuenta actual con ese ID, ese email, `activo=true` y la misma versión. La consulta aplica estas condiciones en PostgreSQL antes de crear la autenticación.

`JwtService.validarTokenAcceso` lee los datos del mismo JWT firmado. `CustomUserDetailsService.cargarParaTokenAcceso` contrasta la cuenta. Solo después se carga la autenticación en el contexto de seguridad y continúa la petición.

Si falta la cuenta, está inactiva, cambió la versión o el JWT es inválido, el filtro devuelve `401 / NO_AUTENTICADO` y no continúa hacia el controlador. Se mantiene el JSON `codigo`, `mensaje`, `timestamp`, el mensaje genérico de token inválido y el mensaje específico ya existente para preautenticación. La ausencia de credencial sigue resuelta por el punto de entrada de seguridad, también con 401.

No se agrega un bloqueo de escritura a las lecturas normales. El control se repite en cada petición; una autenticación que ya comenzó no sustituye las comprobaciones transaccionales de las operaciones que cambian sesiones.

Los access tokens anteriores a SES-03, sin `versionSesion`, ahora reciben 401. Un refresh válido de una cuenta activa permite obtener un access token actualizado. No se interpreta un claim ausente como versión cero.

## SES-05 Renovación del refresh y bloqueos

`POST /auth/refresh` sigue recibiendo `{ "refreshToken": "..." }` por JSON, sin exigir un access token vigente. Devuelve el contrato existente de sesión. Una cuenta inactiva recibe `401 / NO_AUTENTICADO`, con el error actual `Refresh token invalido`, sin crear reemplazos ni modificar el refresh recibido.

La renovación se resuelve en una transacción con este orden:

1. Hashear el valor recibido y consultar únicamente el ID de su cuenta, sin cargar ni bloquear la entidad refresh.
2. Bloquear la cuenta activa mediante `findActivoPorIdConBloqueo`. El estado activo se exige en la consulta SQL, evitando una lectura desactualizada de JPA.
3. Bloquear el refresh, comprobar que sigue perteneciendo a esa cuenta y validar revocación y vencimiento.
4. Crear el reemplazo, revocar el recibido y guardar el vínculo entre ambos. El bloqueo de la cuenta se mantiene hasta confirmar la transacción.

La consulta inicial devuelve un ID porque cargar el refresh antes del bloqueo podría dejar su estado anterior en la caché de JPA. El bloqueo de la cuenta también serializa las renovaciones de distintas sesiones del mismo usuario. La desactivación deberá mantener el mismo orden: cuenta primero, refresh después.

Se conserva la detección de reutilización: presentar un refresh ya reemplazado revoca los refresh activos de la cuenta. Esa revocación se confirma aunque la respuesta sea 401 (`noRollbackFor=RefreshTokenInvalidoException`). Un fallo inesperado al guardar el reemplazo sí revierte la rotación y deja el token original sin consumir.

### Verificación de SES-04 y SES-05

- HTTP con la cadena real de seguridad y PostgreSQL 17.6: cuenta activa con versión actual llega al controlador; cuenta inactiva, eliminada, con versión anterior o credencial inválida recibe 401. Un espía del controlador comprueba que los rechazos no ejecutan su método.
- Casos de identidad y token: versiones ausente/futura/texto/negativa/decimal; ID inexistente o inválido; email distinto, incluso de otra cuenta existente; firma incorrecta; vencimiento; preautenticación; cadena opaca y ausencia de token.
- Reactivación preparada por SQL: conserva la versión incrementada, rechaza el access token anterior y admite uno nuevo. No se agrega una ruta pública de reactivación.
- Renovación normal: un único reemplazo, revocación del original, vínculo persistido y access token nuevo utilizable con la versión vigente.
- Cuenta inactiva, refresh desconocido o vencido: 401 sin crear reemplazos. Reutilización del token rotado: se conserva la revocación de todas las sesiones.
- Fallo forzado de persistencia: rollback de la rotación y reintento exitoso con el original.
- Bloqueo real: una transacción de preparación mantiene bloqueada la cuenta mientras entra la renovación. Se comprueba la espera en PostgreSQL y que la fila refresh siga disponible con `FOR UPDATE NOWAIT`. Tras confirmar inactividad, incremento de versión y revocación preparados por SQL, la renovación devuelve 401 sin reemplazo. Esta prueba verifica el orden de SES-05; las carreras con el servicio real de desactivación siguen en SES-09.

`SesionSeguridadPostgresIT` queda incluida explícitamente en CI. Las pruebas unitarias del refresh también exigen el orden cuenta → token y conservan la regla de confirmación de revocaciones. La observación de `pg_stat_activity` renueva su instantánea dentro de la transacción para detectar la espera real.

En el cierre de SES-04/05, la desactivación completa y la cancelación automática todavía estaban pendientes. La preparación SQL de esa etapa no cerraba SES-08/09; su verificación con el servicio real se registra más adelante.

### Resultado de SES-04 y SES-05

- Regresión completa con la selección actualizada de CI y compilación limpia: 950 pruebas aprobadas, sin fallos, errores ni omisiones.
- Los 28 casos de `SesionSeguridadPostgresIT` usan HTTP automatizado, JWT reales y PostgreSQL 17.6 descartable. Se verifican el rechazo antes del controlador, identidad, versión, rotación, rollback y orden de bloqueos.
- Las pruebas existentes de JWT se ampliaron para leer las credenciales de acceso y rechazar preautenticación en ese uso. Las del refresh ahora verifican el orden cuenta → token y conservan la comprobación de `noRollbackFor`.
- La observación inicial del bloqueo no detectaba la espera porque las estadísticas quedaban en la instantánea de la transacción. Se corrigió la lectura con `pg_stat_clear_snapshot()`, manteniendo la exigencia de espera y `FOR UPDATE NOWAIT` sobre el refresh. La prueba individual y la regresión completa pasan.
- Se mantuvieron las pruebas anteriores de 2FA: quinto acierto, máximo de reservas, consumo simultáneo y rollback de sesión.
- Esa etapa no agregó rutas ni migraciones. SES-06/07 y SES-09 se completaron después, como se registra en las secciones siguientes.

## SES-06 Servicio interno de desactivación

`DesactivacionCuentaService.desactivar(usuarioId, versionSesion)` recibe la identidad y la versión de la credencial autenticada. No es un endpoint ni acepta datos del cuerpo HTTP. El controlador de SES-07 obtiene ambos datos de la autenticación y no permite elegir otra cuenta.

En una sola transacción:

1. Bloquear la cuenta activa con la versión esperada. La condición está en el SQL; una entidad previamente cargada por JPA no permite omitirla.
2. Actualizar solo `activo=false` y `version_sesion=version_sesion+1`. El incremento comprueba el límite de `long` antes de escribir.
3. Recargar la cuenta en JPA para que su copia administrada refleje el cambio sin sobrescribir nombre, email ni Premium de una copia anterior.
4. Revocar todos sus refresh todavía no revocados, incluidos los vencidos. Conservar las filas históricas y las revocaciones anteriores.
5. Invalidar los códigos sin usar, incluidos los vencidos, sin modificar intentos ni marcar `verificado_en` como éxito.
6. Encolar `DEACTIVATE` con actor y entidad iguales al usuario. La auditoría contiene únicamente el estado y la versión anterior y nueva; no incluye credenciales.

Si falla un paso o la confirmación en PostgreSQL, se revierte toda la operación, incluida la auditoría pendiente. Una cuenta inactiva, inexistente o con versión distinta se rechaza antes de escribir. Repetir una desactivación no incrementa otra vez ni duplica el evento. El procesamiento posterior genera un único log aunque se solicite dos veces, y admite que el actor ya esté inactivo.

Se conservan cuenta, mascotas, historial clínico, Premium y registros históricos de autenticación. Las otras cuentas y sus credenciales no cambian.

## SES-08 Reactivación verificada

La prueba inicia dos sesiones mediante login y 2FA reales por HTTP, y prepara un tercer desafío pendiente. Desactiva mediante el servicio real y comprueba el rechazo de access, refresh y preautenticación. Reactiva únicamente con preparación SQL, conservando la versión incrementada y los refresh revocados. Las credenciales antiguas siguen rechazadas; un login con 2FA nuevo y su refresh sí funcionan. No se agrega una ruta de reactivación. El login nuevo respeta la espera de emisión del 2FA; la prueba adelanta el reloj un minuto para comprobarlo sin cambiar esa política.

## SES-09 Carreras verificadas en PostgreSQL

`CicloCuentaPostgresIT` ejecuta dos operaciones en hilos y conexiones reales:

- Desactivación y renovación: se prueba cada una como primera en tomar el bloqueo de la cuenta. Al completar la desactivación, tanto los tokens anteriores como un reemplazo emitido antes de ella quedan inutilizables.
- Desactivación y confirmación 2FA: se verifica cada orden. Si el 2FA termina primero, la desactivación revoca también esa sesión. Si la desactivación termina primero, el 2FA se rechaza.
- Dos desactivaciones con salida simultánea: exactamente una completa, la otra se rechaza, hay un solo incremento y una sola auditoría.

Las pruebas usan barreras, observan la espera real en `pg_stat_activity` y tienen plazos para detectar bloqueos cruzados. Verifican estado, versión, códigos, refresh y uso HTTP de las credenciales, no solo la finalización de los hilos.

## SES-07 Endpoint propio y recuperación de MP

Regla aprobada el 1 de diciembre de 2026: confirmar primero la cancelación en MP y después desactivar. Sin confirmación, conservar la cuenta activa y responder 409 para reintentar. Si MP canceló pero falla el cierre local, informar error y recuperar lo pendiente al reintentar.

El contrato final está en [desactivacion_cuenta_api.md](desactivacion_cuenta_api.md). Incluye identidad y versión del principal autenticado, control de todos los mandatos, checkouts pendientes, rechazo de altas concurrentes, tiempos de espera y conservación de los datos. La cancelación manual mantiene su contrato anterior.

SES-10 incorpora la colección Postman autónoma y la regresión completa; los resultados se registran en el cierre de esta entrega.

### Pruebas incorporadas

- `DesactivacionCuentaPostgresIT`: aislamiento entre cuentas, varias sesiones y códigos históricos, conservación de mascota e historial, auditoría sin secretos y procesamiento único, rechazos sin escrituras, copia JPA anterior, límite del contador y cuenta sin sesiones.
- Fallos forzados en revocación de refresh, invalidación de códigos, después de insertar la auditoría y durante la confirmación real en PostgreSQL. En cada caso se comparan cuenta, credenciales y auditoría antes y después del rollback.
- `CicloCuentaPostgresIT`: ciclo completo de credenciales y carreras descritas arriba. Ambas clases se agregan a la selección de CI.

### Resultado de SES-06, SES-08 y SES-09

- PostgreSQL real: 15 casos de SES-06 y 8 del ciclo y carreras aprobados. Fallos forzados de repositorio y del commit revierten todos los cambios; otras cuentas y el historial se conservan.
- HTTP automatizado: se verifican login y 2FA nuevos, rechazo de access/preautenticación/refresh anteriores, y rechazo de credenciales emitidas durante una carrera antes de la desactivación.
- Unitarias: regresión existente de JWT, refresh y demás módulos aprobada; no se agregan unitarias que repliquen las consultas de esta operación.
- Regresión completa con selección actualizada de CI: 973 pruebas aprobadas, sin fallos, errores ni omisiones. Incluye las pruebas nuevas y conserva las anteriores.
- En esa etapa, Postman estaba pendiente porque SES-07 todavía no estaba habilitado. Su ejecución corresponde al cierre de SES-07/10 registrado a continuación.

La primera ejecución detectó un problema al configurar el espía de auditoría fuera de una transacción `MANDATORY`. La prueba ahora configura el objeto objetivo del proxy de Spring; el servicio real sigue exigiendo la transacción y el fallo se fuerza después de insertar y vaciar la auditoría. La ejecución focalizada y la regresión completa pasan, sin cambiar la exigencia de rollback.

## Cierre de SES-07 y SES-10 — 1 de diciembre de 2026

- **Unitarias:** cancelación interna de mandatos autorizados, pausados y pendientes; la cancelación manual conserva su contrato. Se rechazan tiempos de espera no positivos.
- **HTTP real local:** una respuesta demorada produce el timeout de lectura configurado. No se depende de que MP falle para verificar ese límite.
- **HTTP y PostgreSQL 17.6 real:** identidad propia, autenticación, Free/Premium, cancelación de todos los mandatos y conservación de pagos/cobertura. Se verifican identidad remota incorrecta, datos faltantes, cancelación parcial, fallos de MP y rollback local seguido de recuperación por reintento. MP está simulado en estos casos.
- **Concurrencia y regresión:** siguen pasando las carreras con refresh, 2FA y doble desactivación. Se rechaza una suscripción nueva aparecida durante la consulta a MP. Una prueba reprodujo que una actualización de Premium con una copia anterior podía reactivar la cuenta; con `@DynamicUpdate`, conserva la inactividad y la versión incrementada.
- **Regresión completa:** `clean verify` con la selección actualizada de CI y Java 21: 1007 pruebas, sin fallos, errores ni omisiones. CI incluye explícitamente `DesactivacionPropiaPostgresIT`; las pruebas del cliente y del timeout están incluidas mediante `*Tests`.
- **Postman ejecutado con Newman en QA:** 27 solicitudes y 47 aserciones aprobadas. Se crean dos cuentas exclusivas mediante registro y Mailpit. Se desactiva A con dos sesiones: ambos access, ambos refresh y la preautenticación anterior reciben 401. Enviar el ID de B en cuerpo/query no permite desactivarla: B sigue accediendo y renovando su sesión. El último paso desactiva B.
- **Comprobación SQL después de Postman:** ambas cuentas quedan inactivas, con versión 1, sin refresh sin revocar y con una única auditoría `DEACTIVATE` encolada y procesada por cuenta. Los registros clínicos, mascotas y suscripciones previos se conservan.
- **QA:** backend, DB y Mailpit saludables; código `0fedae227051319dea45d20ccf1d62f1429e6192`, Flyway 15 y el mismo volumen `mismascotas-qa_datos_qa`. El hook del commit creó un respaldo antes de actualizar. La corrida agrega únicamente sus cuentas y credenciales de prueba; no requiere datos personales del entorno.

La colección no prueba cancelaciones nuevas contra MP real. Los escenarios remotos de esta entrega usan proveedor simulado y PostgreSQL real, como se detalla arriba. La verificación real anterior de `YA_CANCELADA` cubrió la repetición de una cancelación existente.
