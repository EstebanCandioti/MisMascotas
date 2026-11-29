# Verificación 2FA transaccional

## Estado de esta documentación

Este documento conserva las decisiones y resultados de la primera corrección transaccional. La política actual, que agrega reserva previa, cinco intentos y espera entre emisiones, está en [2fa_limites.md](2fa_limites.md). El conteo posterior descrito aquí fue reemplazado; los 870 tests corresponden a la regresión anterior a los límites.

## Objetivo y alcance

Un código puede crear una sola sesión, incluso ante veinte verificaciones simultáneas. Si falla la creación de la sesión, su consumo debe revertirse. Los intentos con un código incorrecto deben conservarse aunque la validación termine con rollback.

La primera corrección conservó los endpoints, DTO y errores públicos de autenticación y agregó un contador interno sin tope. El desarrollo posterior aplica los límites acordados sin bloquear cuentas. La modificación se desarrolla en `fix-2fa-atomico`, separada del trabajo previo de PDF.

## Decisiones de la primera corrección

- `AuthService` valida el token de preautenticación y coordina el flujo. Un servicio separado abre la transacción de validación, consumo y creación de la sesión; esto permite que Spring aplique la transacción mediante su proxy.
- El consumo es un `UPDATE` condicional por código, usuario, valor, disponibilidad y vencimiento. Solo una fila modificada autoriza la sesión. No se depende de una lectura previa como garantía de exclusión.
- El refresh token y la auditoría pendiente de login se guardan en la misma transacción que el consumo. Una falla revierte esos cambios juntos.
- Un código incorrecto provoca el rollback de la verificación. Después, `AuthService` recibe una excepción interna con el identificador del código e incrementa atómicamente `intentos_fallidos` en una transacción `REQUIRES_NEW`, antes de devolver el error público `CODIGO_INVALIDO`. Así el intento queda confirmado y la transacción fallida ya liberó su conexión; no se retiene una conexión mientras se solicita otra para contar el fallo. El identificador interno no se expone en la respuesta.
- Generar/reemplazar códigos es una operación transaccional bajo bloqueo del usuario. La invalidación anterior modifica solo `usado`, para conservar contadores concurrentes.
- El código vencido se maneja fuera de la transacción fallida de verificación. Se confirma el reemplazo antes de notificarlo. El correo se dispara con `AFTER_COMMIT`, siguiendo el patrón existente de cuidado compartido.

## Persistencia

Flyway V13 agrega `codigo_verificacion.intentos_fallidos`, entero no negativo, obligatorio y con valor inicial cero para filas existentes. No se modifica la migración base ni se alteran los códigos o sesiones existentes.

## Comprobaciones requeridas

Pruebas de integración con Testcontainers y PostgreSQL 17.6, sin usar la base QA habitual:

1. Veinte hilos verifican el mismo código: uno recibe sesión, diecinueve se rechazan y se conserva un solo refresh token y una sola auditoría de login.
2. Una excepción forzada al guardar el refresh token revierte el consumo y no guarda sesión ni auditoría. Al retirar la falla se puede usar el mismo código.
3. Cinco códigos incorrectos consecutivos provocan rollback en cada validación y dejan el contador en cinco. El código permanece sin usar y no se crean sesiones.

Se comprueban además el vencimiento y su notificación después del commit, la cuenta inactiva y el contrato HTTP de autenticación. Las pruebas usan el proxy transaccional real de Spring, consultas SQL posteriores al commit y sincronización explícita para la carrera, sin depender de pausas arbitrarias.

## Ejecución

Con Docker activo:

```powershell
$env:SPRING_PROFILES_ACTIVE='ci'
$env:SPRING_CONFIG_LOCATION='classpath:/'
$env:JAVA_TOOL_OPTIONS='-Duser.timezone=UTC'
.\mvnw.cmd -B -ntp '-Dtest=VerificacionDosFactoresPostgresIT' test
```

La prueba crea y elimina su propio contenedor. La ausencia de Docker debe hacerla fallar, no omitirla. El workflow de backend incluye explícitamente esta clase.

## Resultado verificado

La ejecución completa de CI local finalizó con `BUILD SUCCESS`: **870 pruebas, cero fallos, errores u omisiones**, y JAR generado. Incluye seis casos de `VerificacionDosFactoresPostgresIT`, con Testcontainers 2.0.5 y PostgreSQL 17.6, y 17 pruebas de migraciones.

| Escenario | Resultado |
|---|---|
| Veinte lecturas concurrentes del mismo código antes del consumo | Una sesión, diecinueve rechazos, un refresh y una auditoría pendiente de login. |
| Repositorio de refresh lanza una excepción | El código queda sin usar; no se guarda sesión ni auditoría. El mismo código funciona al retirar la falla. |
| Cinco códigos incorrectos | Cinco rollbacks comprobados y contador persistido en cinco; el código sigue sin usar. Cada incremento ocurre después de completar el rollback. |
| Código vencido | HTTP 410, reemplazo persistido y correo observable desde una conexión independiente después del commit. |
| Cuenta inactiva | HTTP 401; código sin consumir y ninguna sesión creada. |
| Rollback al generar un código | No se envía correo y se conserva el código anterior disponible. |
| Actualización desde V12 | Se conservan los códigos y sus estados; los contadores se inicializan en cero y rechazan valores negativos. |

La verificación de configuración empaquetada y `git diff --check` también pasó. Las dependencias Testcontainers se mantienen fuera del JAR de producción. No se actualizó el backend QA habitual ni se aplicó V13 sobre su base.

### Comparación contra el flujo anterior

El 29/11/2026 se ejecutaron los tres casos principales con el mismo archivo de prueba en dos copias aisladas, ambas con Testcontainers y PostgreSQL 17.6. Los servicios `AuthService` y `CodigoVerificacionService` de la copia anterior corresponden al commit `afee184b944848afae080168066f4d8daecc8ea9`, sin cambios de lógica. Solo se incorporó la infraestructura necesaria para compilar y observar las pruebas: dependencias Testcontainers, campo/migración del contador y firmas adicionales del repositorio que el flujo anterior no utiliza.

| Caso | Flujo anterior | Flujo corregido |
|---|---|---|
| Veinte hilos | Veinte respuestas de sesión; falla la exigencia de una sola. | Una sesión y diecinueve rechazos. |
| Falla al guardar el refresh | El código queda usado. | El consumo se revierte y se puede reintentar. |
| Código incorrecto | El contador sigue en cero; falla en el primer intento. El flujo anterior no implementaba este contador. | Cinco intentos y cinco rollbacks dejan el contador en cinco. |

La copia anterior produjo tres fallos de aserción y cero errores de preparación/contexto; la corregida pasó los tres casos. Las barreras esperan lecturas reales de PostgreSQL y no imponen que el código anterior tenga una transacción, para que las pruebas fallen por el comportamiento observado.
