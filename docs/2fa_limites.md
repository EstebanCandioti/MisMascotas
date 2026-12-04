# Límites de verificación y emisión del 2FA

## Alcance

Cada código admite cinco reservas de verificación. La reserva se guarda antes de comparar el valor, en una transacción independiente. La cuenta conserva un único código disponible y debe respetar una espera creciente para emitir otro. No se bloquean cuentas ni se cambian las reglas de JWT, contraseña o refresh.

Esta política reemplaza el conteo posterior de fallos documentado en [2fa_transaccional.md](2fa_transaccional.md). Se conserva la sesión exitosa con access y refresh tokens. Los desafíos de preautenticación agregan la espera de reenvío y los errores de código agregan los intentos restantes, como se describe en el contrato HTTP. Los errores de código incorrecto o agotado siguen siendo `400 / CODIGO_INVALIDO`; el vencido conserva `410 / CODIGO_EXPIRADO`, salvo que corresponda rechazar una nueva emisión por espera.

## Verificación

1. `AuthService` valida la firma, el vencimiento, el tipo y la presencia de `versionSesion` en el token de preautenticación. Identidad y versión se leen del mismo JWT.
2. `IntentosDosFactoresService.reservar` abre una transacción `REQUIRES_NEW`, bloquea la cuenta y exige que esté activa y que su versión coincida con la preautenticación, mediante un predicado SQL. Un token anterior o sin versión recibe 401 sin gastar reservas. Busca el código disponible y verifica presupuesto y vencimiento. Confirma una reserva y devuelve su ID.
3. Esa transacción termina antes de abrir la de sesión. No se mantiene una conexión exterior esperando otra para reservar.
4. `VerificacionDosFactoresService` bloquea la misma cuenta, vuelve a exigir cuenta activa y versión coincidente en SQL, y consume exclusivamente el ID reservado. Consumo, marca de éxito, refresh y auditoría pendiente se confirman juntos.
5. Si falla la sesión, el código queda sin usar y sin marca de éxito. La reserva no se devuelve. Si era la quinta, el código queda agotado aunque siga sin usar.

La reserva ejecuta un `UPDATE` condicional equivalente a:

```sql
UPDATE codigo_verificacion
SET intentos_verificacion = intentos_verificacion + 1
WHERE id_codigo = :id AND usuario_id = :usuario
  AND usado = false AND expira_en > :ahora
  AND intentos_verificacion < :limite;
```

Solo una fila modificada concede una reserva. La comparación se realiza en el consumo:

```sql
UPDATE codigo_verificacion
SET usado = true, verificado_en = :ahora
WHERE id_codigo = :id_reservado AND usuario_id = :usuario
  AND codigo = :valor AND usado = false AND expira_en > :ahora;
```

El consumo no vuelve a exigir `intentos_verificacion < 5`: después de cuatro fallos, la quinta reserva debe poder acertar. El valor correcto también ocupa una reserva. El contador representa reservas, no exclusivamente fallos.

Las tres operaciones que compiten por la cuenta —reserva, emisión y sesión— usan el mismo orden de bloqueo: usuario primero, código después. Así una emisión no cambia el código que una solicitud ya reservó ni puede completar el consumo de su reemplazo. PostgreSQL impone además la unicidad del código disponible.

## Emisión y espera

La emisión aplica una sola política a registro, login y reemplazo automático de un código vencido. Bajo el bloqueo de la cuenta se comprueba la espera, se invalidan los códigos anteriores y se guarda el nuevo. El correo se solicita después del commit. Si la emisión hace rollback, el código anterior conserva su disponibilidad y no se envía correo.

| Emisiones de la racha antes del pedido | Espera desde la última emisión |
|---|---|
| 0 | Sin espera |
| 1 | 1 minuto |
| 2 | 5 minutos |
| 3 | 15 minutos |
| 4 o más | 60 minutos |

Ejemplo: primer código a las 10:00; segundo permitido a las 10:01. Si se emite allí, el tercero se permite a las 10:06. Rechazar un pedido a las 10:03 no mueve ese horario.

La racha se reinicia al confirmar una verificación y su sesión, o al completar 24 horas sin emitir códigos. El refresh no interviene. Un pedido rechazado no modifica fechas ni invalida el código actual. Durante la espera se puede verificar el código actual si todavía es válido y tiene presupuesto.

Se consultan solo las cuatro emisiones más recientes: alcanzan para decidir el nivel máximo. La lectura se detiene ante una marca de verificación exitosa o una pausa de al menos 24 horas entre emisiones. No se usa una ventana móvil de las últimas 24 horas: emitir cada 23 horas conserva la racha y alcanza el nivel máximo.

`orden_emision` es una identidad de PostgreSQL que desempata emisiones con la misma fecha. Permite emitir inmediatamente después de un éxito sin confundir ese código con el anterior. No es un identificador público. Las fechas de emisión se guardan con precisión de microsegundos, como PostgreSQL, para evitar redondeos hacia el futuro.

## Contrato HTTP

Se mantienen `POST /auth/register`, `/auth/login`, `/auth/verificar-codigo` y `/auth/refresh`.

### Pedir otro código sin conservar la contraseña

```http
POST /auth/reenviar-codigo
Authorization: Bearer <token de preautenticación>
```

No requiere cuerpo, email ni contraseña. La identidad se toma exclusivamente del JWT de preautenticación. Se validan firma, vencimiento, tipo, cuenta activa y `versionSesion`; un access token no sirve para esta ruta. La emisión existente vuelve a comprobar cuenta y versión bajo el bloqueo de la cuenta, respeta la espera, invalida el código anterior y solicita el correo después del commit.

Respuesta `200 OK`, con el mismo contrato del login:

```json
{
  "token": "<token de preautenticación>",
  "tipo": "Bearer",
  "mensaje": "Codigo de verificacion enviado",
  "reenvioDisponibleEnSegundos": 60,
  "intentosRestantes": 5
}
```

El front debe reemplazar su token de preautenticación con el recibido. Esto no crea una sesión ni devuelve access o refresh tokens. La espera se comparte con login y con el reemplazo por vencimiento: cambiar de ruta no la reinicia ni la evita. El reenvío no reserva intentos de verificación.

- Sin token, token inválido, vencido o de acceso, cuenta inexistente/inactiva o versión diferente: `401 / NO_AUTENTICADO`, sin generar códigos ni correos.
- Durante la espera: `429 / ESPERA_CODIGO_VERIFICACION` con `Retry-After`; el código anterior conserva su estado y puede verificarse si sigue vigente y tiene intentos disponibles.
- Al cumplirse la espera: se emite otro código, queda invalidado el anterior y el nuevo dispone del presupuesto habitual de cinco verificaciones.
- Si falla la persistencia, la transacción revierte el reemplazo y no solicita el correo.
- Si la preautenticación vence durante la espera, se vuelve al login. Ese login mantiene la espera acumulada.

Para **WEB-AUT-02**, usar esta ruta en el botón de reenvío y descartar la contraseña al finalizar el login. No es necesario conservarla en memoria ni en almacenamiento del navegador.

### Recuperar el estado al recargar la página

```http
GET /auth/estado-codigo
Authorization: Bearer <token de preautenticación vigente>
```

Respuesta `200 OK`, sin código secreto ni credenciales nuevas:

```json
{
  "intentosRestantes": 3,
  "reenvioDisponibleEnSegundos": 42
}
```

La cuenta se identifica exclusivamente con el JWT; no se acepta seleccionar otra cuenta mediante email o ID. Se validan firma, tipo, vencimiento, cuenta activa y versión de sesión. El acceso normal no reemplaza la preautenticación: token ausente, vencido, inválido, de acceso o de otra versión reciben `401 / NO_AUTENTICADO` sin exponer el estado.

La lectura se coordina con la reserva, emisión y desactivación usando el bloqueo existente de la cuenta, sin modificar filas. No incrementa intentos, emite códigos o correos, crea sesiones ni renueva la preautenticación. Responde `Cache-Control: no-store` para evitar reutilizar un contador anterior. Siempre debe consultarse el estado actual después de recuperar el token de preautenticación al recargar la página.

Si el código está agotado, vencido, consumido o no hay uno disponible, devuelve `intentosRestantes: 0`. La espera sigue calculándose con las emisiones guardadas. Un código histórico con un contador superior al límite también devuelve cero. La consulta no reemplaza automáticamente un código vencido.

### Datos para mostrar el estado en la pantalla

Los `200` de registro, login y reenvío incluyen `intentosRestantes`, calculado con el presupuesto y la configuración reales al emitir el código. Así la pantalla conoce el límite inicial sin fijar cinco en el front. También incluyen `reenvioDisponibleEnSegundos`: entero no negativo con la espera para **pedir otro código**, calculada con la política actual y las emisiones guardadas. No es el vencimiento del código ni el del JWT. No debe confundirse el permiso para realizar la emisión que acaba de tener éxito con la espera para la siguiente: después de emitir corresponde el próximo nivel de la racha (60, 300, 900 o 3600 segundos con la configuración actual).

La emisión y el cálculo conservan el bloqueo de la cuenta en la misma transacción. La espera es una instantánea tomada antes del commit; el front puede iniciar una cuenta regresiva con ese valor. Si una petición posterior devuelve `429`, debe actualizarla con `Retry-After`. Una verificación exitosa o la pausa de 24 horas conservan su regla de reinicio; no se cambia la política.

Los errores `400 / CODIGO_INVALIDO` agregan `intentosRestantes` a los tres campos comunes:

```json
{
  "codigo": "CODIGO_INVALIDO",
  "mensaje": "El codigo no es valido",
  "timestamp": "2026-12-04T19:30:00Z",
  "intentosRestantes": 3
}
```

El valor corresponde al código que se intentó verificar, después de las reservas ya confirmadas. Se lee de PostgreSQL mediante una consulta escalar para no usar un contador anterior al UPDATE que pudiera estar en la caché de JPA. El rollback de una comparación fallida no devuelve la reserva ni modifica este resultado.

- Primer fallo: 4; luego 3, 2, 1 y 0, con el límite actual de cinco reservas.
- Agotado: 0, incluso si se vuelve a enviar el valor correcto; no se incrementa por encima del límite ni se compara otra vez.
- Consumido, reemplazado o sin código disponible: 0. No se informa el presupuesto de un código nuevo para una reserva vieja.
- Nunca se devuelven cantidades negativas, tampoco con un contador histórico mayor al límite actual.
- `401`, `410`, `429`, errores de validación del cuerpo y errores inesperados conservan sus contratos; no se añade un contador de intentos a errores de autenticación.

El front puede mostrar “Código incorrecto. Te quedan N intentos” o, si recibe 0, indicar que ese código ya no admite más verificaciones y ofrecer pedir otro. Las respuestas son instantáneas; conviene evitar envíos duplicados de la pantalla mientras hay una verificación pendiente. El servidor sigue imponiendo el límite aunque se hagan llamadas en paralelo.

### Espera de emisión

Cuando no se permite emitir otro código:

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 60
Access-Control-Expose-Headers: Authorization, Content-Disposition, Retry-After
Content-Type: application/json
```

```json
{
  "codigo": "ESPERA_CODIGO_VERIFICACION",
  "mensaje": "Esperá 60 segundos antes de pedir otro código",
  "timestamp": "2026-11-29T12:00:00Z"
}
```

`Retry-After` contiene segundos positivos redondeados hacia arriba. La fecha del ejemplo es ilustrativa. El header se expone por CORS para que la web pueda mostrar la espera. No se implementa una cuenta regresiva en el frontend en este cambio.

| Caso | Respuesta |
|---|---|
| Incorrecto, agotado, consumido o reemplazado | `400 / CODIGO_INVALIDO` |
| Vencido y reemplazo permitido | Se confirma el reemplazo; `410 / CODIGO_EXPIRADO` |
| Vencido pero su reemplazo debe esperar | `429 / ESPERA_CODIGO_VERIFICACION`; no se promete un correo |
| Cuenta inactiva o preautenticación inválida | Error de autenticación existente |
| Falla de persistencia al crear la sesión | Error existente; rollback de consumo y sesión, reserva conservada |

El mensaje exitoso histórico de login indica que se solicitó el correo; no acredita recepción SMTP. Una falla posterior al commit no elimina el código ni reinicia la espera. El servicio de correo mantiene su envío asíncrono y su manejo de errores.

## Configuración y persistencia

Los valores se centralizan en `PoliticaDosFactores` y se configuran desde la plantilla pública de propiedades:

| Propiedad | Variable de entorno | Valor por defecto |
|---|---|---|
| `auth.codigo-verificacion.max-intentos` | `AUTH_CODIGO_VERIFICACION_MAX_INTENTOS` | `5` |
| `auth.codigo-verificacion.esperas-minutos` | `AUTH_CODIGO_VERIFICACION_ESPERAS_MINUTOS` | `0,1,5,15,60` |
| `auth.codigo-verificacion.reinicio-horas` | `AUTH_CODIGO_VERIFICACION_REINICIO_HORAS` | `24` |

La duración del código conserva su configuración existente de diez minutos. La escala de emisión tiene cinco posiciones; se valida que empiece en cero y no decrezca.

V13 se conserva sin modificaciones. V14:

- Renombra `intentos_fallidos` a `intentos_verificacion`, preservando los valores históricos, incluso si superan cinco. Un valor por encima del límite ya está agotado.
- Agrega `verificado_en` nullable. No infiere éxitos de filas históricas con `usado=true`, porque también podían representar reemplazos.
- Agrega `orden_emision` y un índice por cuenta, fecha y orden para leer las cuatro emisiones recientes.
- Si existían varios códigos sin usar de una cuenta, conserva disponible solo el más reciente y marca los demás usados. No elimina filas.
- Agrega un índice único parcial por usuario para los códigos con `usado=false`.

No se agrega ninguna tabla. Sin marcas históricas de éxito se aplica la racha conservadora según las emisiones disponibles, hasta un nuevo éxito o una pausa de 24 horas.

## Alertas

`AlertasDosFactoresService` registra motivo, ID de cuenta, IP remota y fecha ante verificación rechazada, código agotado y emisión durante la espera. No registra códigos, correos, contraseñas ni tokens. Obtiene la IP del request del servidor y no interpreta directamente `X-Forwarded-For`. Un llamado interno queda identificado como `sin-contexto-http`.

Estas alertas no bloquean cuentas. El control adicional del login y el rate limiting quedan postergados fuera del MVP por decisión del usuario del 3 de diciembre de 2026; se registran como LGN-01/02 en `backlog_mvp.md`.

## Pruebas y Postman

`VerificacionDosFactoresPostgresIT` comprueba el quinto acierto, agotamiento, 20 solicitudes correctas e incorrectas, reservas visibles antes del consumo, rollback de sesión, reemplazo, correo posterior al commit, cuenta inactiva, todos los niveles de espera, límites exactos, 24 horas, pausas de 23 horas, refresh, CORS y carreras de emisión/verificación. Usa Testcontainers con PostgreSQL 17.6 y `Clock` controlado, sin esperas reales para simular el paso de días.

`LimitesDosFactoresPostgresIT` contiene cuatro casos HTTP ejecutables también contra la copia anterior: sexto intento, 20 fallos simultáneos, reserva conservada ante falla de sesión y 429 al repetir login. La única adaptación de lectura es el nombre del contador antes/después de V14. No cambia las aserciones entre versiones.

`MigracionesPostgresIT` conserva la prueba dirigida de V13 y agrega una actualización desde V13 a V14 con datos existentes, presupuesto histórico excedido, ausencia de falsos éxitos y unicidad.

La colección `postman/MisMascotas Limites 2FA.postman_collection.json` se ejecuta completa en Runner con el entorno `MisMascotas Local`. Usa `baseUrl` y `mailpitUrl`. Crea una cuenta sintética de prueba nueva por corrida y obtiene sus códigos automáticamente desde Mailpit. No cambia `email`, `password` ni `accessToken` del entorno. No hace falta cargar credenciales ni pegar códigos.

Los pasos 10, 19 y 21 usan el reenvío con preautenticación, sin credenciales. La colección prueba cuatro fallos y quinto acierto, rechazo de reutilización, emisión inmediata tras éxito, cinco fallos y sexto acierto rechazado, 429 y refresh que conserva la espera. Deben completarse en menos de un minuto para mantener vigente la primera espera. La colección no borra mensajes ajenos ni cuentas. Al finalizar, se puede desactivar la cuenta sintética mediante `DELETE /usuario/me` usando su access token; no se deben desactivar cuentas compartidas del seed. Los escenarios con horas, rollback y concurrencia se cubren en CI.

La colección 1.1 copia sus variables internas `dosFa*` al ámbito local de cada petición. Así los valores de una corrida no pueden ser reemplazados por variables viejas del entorno o los datos del Runner; `baseUrl` y `mailpitUrl` siguen tomando la configuración del entorno. El paso inicial también actualiza el ámbito local después de generar la nueva cuenta. No se deben cambiar los cuerpos para usar otra cuenta. Si el correo pertenece a otro destinatario, no se guarda su código y Runner se detiene; también se detiene cuando un paso necesario para obtener la sesión falla. Esto evita que fallos de preparación produzcan resultados engañosos en los pasos siguientes.

El backend y V14 deben estar disponibles antes de ejecutar la colección. La implementación inicial se validó sin actualizar QA ni crear commits. Posteriormente, el usuario autorizó crear commits locales para que el flujo `post-commit` actualice el QA habitual. Producción y el envío de cambios al remoto quedan fuera de esta autorización.

## Resultado verificado el 29 de noviembre de 2026

- Regresión completa del workflow de backend: **897 pruebas aprobadas, cero fallos, errores u omisiones**, con `BUILD SUCCESS` y JAR generado.
- Dentro de esa ejecución: **32 pruebas específicas de 2FA** con Testcontainers/PostgreSQL 17.6 y HTTP, y **18 pruebas de migraciones**, incluida V13 → V14.
- Comparación con la copia previa a los límites: el mismo archivo de cuatro pruebas falla en los cuatro casos anteriores y pasa en la versión actual. No hubo errores de preparación. Los servicios anteriores se conservaron sin cambios.
- Newman contra una instancia HTTP aislada y Mailpit real: **67 aserciones aprobadas**. Los 21 pasos hicieron 27 solicitudes por las lecturas repetidas de Mailpit mientras llegaban los mensajes. El primer código quedó verificado con cinco reservas y el segundo agotado, sin verificar, con cinco reservas.
- Configuración pública comprobada dentro del JAR; Testcontainers no se incluyó en producción. V13 conserva su hash original y `git diff --check` pasó.
- En esa validación inicial se retiraron el proceso HTTP, Mailpit y PostgreSQL temporales. QA y producción permanecieron sin cambios y no se crearon commits.

Para repetir solo las pruebas 2FA, desde `backend` y con Docker activo:

```powershell
$env:SPRING_PROFILES_ACTIVE='ci'
$env:SPRING_CONFIG_LOCATION='classpath:/'
$env:JAVA_TOOL_OPTIONS='-Duser.timezone=UTC'
.\mvnw.cmd -B -ntp '-Dtest=VerificacionDosFactoresPostgresIT,LimitesDosFactoresPostgresIT' test
```

Las pruebas crean PostgreSQL descartables y fallan si Docker no está disponible; no se omiten silenciosamente.

## Diagnóstico del contenedor QA local

El 29/11/2026 se comprobó por lectura que `mismascotas-qa-backend-1` todavía usaba la imagen `local-cde60bc`, de la etapa de PDF, y que su base estaba en V12. No tenía V13 ni V14. Por lo tanto, esa instancia no podía pasar los casos de agotamiento o espera de emisión de esta colección, aunque las pruebas aisladas del código nuevo fueran exitosas. Actualizar la colección no actualiza el backend.

Se preparó la imagen local `mismascotas-backend:fix-2fa-atomico-local` para revisar y validar. Después, el usuario autorizó la actualización mediante commits locales. El worktree `backend-2fa` debe tener configurado su hook y `.qa-local/config.json`; cada commit que afecta el backend activa el flujo documentado en [qa_local_automatica.md](qa_local_automatica.md). Ese flujo construye las imágenes desde el commit, respalda la base y conserva su volumen; Flyway aplica V13 y V14 al iniciar el backend nuevo. No se restablece el seed.

La imagen preparada y la colección 1.1 se validaron juntas en otro Compose descartable: 21 pasos y 61 aserciones aprobadas, sin fallos, aun proporcionando variables `dosFa*` viejas desde el entorno. No hicieron falta consultas repetidas a Mailpit en esta corrida; de allí la diferencia respecto de las 67 aserciones de la ejecución anterior. Una comprobación adicional verificó que un correo ajeno produzca el fallo de destinatario, borre el código anterior y detenga Runner. El entorno de validación se retiró; el QA habitual permaneció en su imagen anterior y V12.

## Reenvío con preautenticación — 4 de diciembre de 2026

Se agregó `POST /auth/reenviar-codigo` reutilizando `CodigoVerificacionService`; no cambia el esquema ni la política central de emisión. `ReenvioCodigoPostgresIT` se incorpora explícitamente al grupo A del CI.

Verificación local realizada:

- **HTTP con la cadena de seguridad y PostgreSQL 17.6 real (Testcontainers):** reenvío sin cuerpo ni contraseña, respuesta de preautenticación y verificación del código nuevo; el código reemplazado se rechaza y el reenvío no crea sesiones.
- **Espera:** rechazo con `Retry-After` al principio y justo antes del límite; CORS permite leer el header. El rechazo conserva todas las columnas de los códigos y permite verificar el vigente. Login y reenvío comparten la misma racha; al cumplirse la espera se permite el reemplazo.
- **Credenciales:** ausencia, Bearer vacío, valor opaco, firma inválida, vencimiento, access token y preautenticación sin versión; también cuenta inexistente/inactiva, versión anterior y reactivación con una versión nueva. Todos reciben `401 / NO_AUTENTICADO` sin escrituras ni correos.
- **Persistencia y concurrencia:** código agotado reemplazado con presupuesto nuevo; excepción forzada al guardar que revierte la invalidación y no envía correo; reenvíos simultáneos producen una sola emisión y los restantes reciben espera.
- **Regresión:** pruebas unitarias y HTTP existentes, límites y consumo atómico del 2FA, validación de JWT, rotación de refresh, desactivación y ciclo de cuenta. La prueba de arranque general se repitió correctamente después de preparar su base temporal de CI, que faltaba en la primera ejecución.

La colección de límites 2FA se actualiza a 1.2: los pasos 10, 19 y 21 usan la ruta nueva sin credenciales. El contrato y WEB-AUT-02 quedan alineados con este flujo.

La colección completa se ejecutó con Newman contra `mismascotas-qa` actualizado al commit `60b5842` y Mailpit real. Pasaron el quinto acierto, el rechazo de reutilización, el reenvío sin contraseña después del éxito, el agotamiento del código nuevo, los errores `429` con `Retry-After` y la renovación de refresh que no reinicia la espera. La cuenta sintética de esa corrida se desactivó al finalizar mediante login, 2FA y `DELETE /usuario/me`. Las cuentas compartidas del seed no se modificaron. La actualización automática dejó backend y DB saludables, conservó el volumen y mantuvo Flyway en V15; esta tarea no requiere migración nueva.

## Metadatos para la pantalla — 4 de diciembre de 2026

Se agregan `intentosRestantes` a `400 / CODIGO_INVALIDO` y `reenvioDisponibleEnSegundos` al `200` de registro/login/reenvío, sin cambiar los códigos HTTP ni el contrato de la sesión completa. No se agrega una migración.

Pruebas locales ejecutadas:

- **HTTP y PostgreSQL 17.6 real mediante Testcontainers:** contador persistido que baja de cuatro a cero, rechazos posteriores que se mantienen en cero, código consumido, contador histórico superior al límite y ausencia de este dato en errores de autenticación. Se conserva la reserva aunque la comparación haga rollback.
- **Esperas:** cada emisión informa la espera para la siguiente; se comprueban los niveles configurados, los segundos transcurridos y la coincidencia con `Retry-After`. Registro, login, éxito confirmado y 24 horas sin emisión informan el nivel inicial cuando corresponde.
- **Concurrencia y reemplazo:** las respuestas de intentos simultáneos mantienen un contador válido; una reserva anterior a un reenvío no informa los intentos del código nuevo. Se conserva una única emisión ante reenvíos concurrentes.
- **Regresión:** pruebas unitarias y HTTP de entrada/errores, consumo atómico del 2FA, quinto acierto, reservas agotadas, rollback de refresh, verificación JWT, rotación de sesiones, desactivación y ciclo de cuenta. `verify` finalizó correctamente.

Los nuevos casos quedan en las clases de 2FA que ya ejecuta el CI. La colección 1.3 verifica los campos nuevos y sus valores, además del contrato anterior de sesión y de `429`.

## Estado inicial y recarga — 4 de diciembre de 2026

Registro, login y reenvío incluyen `intentosRestantes` en su respuesta de preautenticación. El valor se obtiene con la misma configuración y datos usados por el servicio, sin fijar cinco en el DTO. `GET /auth/estado-codigo` recupera el estado actual mediante preautenticación vigente y responde sin caché; no requiere una migración.

Pruebas verificadas:

- **HTTP y PostgreSQL 17.6 real con Testcontainers:** consultas repetidas antes y después de cada intento conservan el contador, los códigos y las sesiones; no generan correo. Después del reenvío, el estado consultado coincide con los intentos y la espera de la emisión.
- **Estados sin código utilizable:** agotado, vencido, consumido, inexistente y contador histórico excedido devuelven cero sin emitir un reemplazo. La consulta actualiza la espera según los segundos transcurridos y responde `Cache-Control: no-store`.
- **Seguridad HTTP:** token ausente, inválido, de acceso, vencido o sin versión; cuenta inactiva, versión anterior o cuenta inexistente reciben `401`, sin exponer el contador ni modificar datos.
- **Prueba unitaria del registro:** transporta el presupuesto provisto por el servicio, incluso si difiere del límite por defecto, y conserva la espera y la preautenticación.
- **Regresión:** entradas y errores HTTP, quinto acierto, agotamiento, reservas y consumo atómicos, rollback, carreras de emisión/verificación, JWT, refresh, desactivación y ciclo de cuenta. `verify` finalizó correctamente.

La colección 1.4 agrega consultas de estado al iniciar, después de fallos, después del reenvío y con el código agotado. Las clases modificadas ya están incluidas en CI.

La colección completa 1.4 se ejecutó con Newman contra QA actualizado al commit `77e1f85` y Mailpit real. Pasaron el contador inicial, el estado después de cuatro fallos, el quinto acierto, el reenvío con presupuesto nuevo, la recarga con cero intentos, los rechazos `429` y la renovación de refresh que conserva la espera. También se verificaron los metadatos de intentos restantes y espera introducidos en el commit anterior. La cuenta sintética se desactivó al finalizar usando la sesión obtenida por la colección; las cuentas compartidas no se modificaron. Backend y DB quedaron saludables y Flyway se conservó en V15.
