# Pipeline del backend y actualización de QA

## Alcance actual

GitHub Actions verifica el backend con PostgreSQL temporal y publica las imágenes
de backend y DB con seed en Docker Hub. Flyway está incorporado al backend y a CI.
La imagen DB contiene directamente el esquema actual V9. No se modifica la entrega de QA existente,
no se ejecuta SQL en Supabase y no se publica desde la rama `feature-pagos`.

La migración automática está implementada y se verifica con bases nuevas y anteriores.
Falta integrarla en el Compose y en la publicación de la entrega QA.
Por eso esta etapa publica `sha-<commit-completo>`, sin mover una etiqueta `qa`
ni reemplazar los digests del paquete distribuido. Esta imagen no constituye
por sí sola una entrega nueva para testers.

## Archivos

- `.github/workflows/backend-qa.yml`: verificación y publicación.
- `ci/compose.yaml`: PostgreSQL 17.6 temporal, exclusivo de CI.
- `ci/verificar_configuracion.py`: verifica la plantilla pública y la exclusión de la configuración local.
- `backend/configuracion/application.properties`: plantilla pública para CI y Docker.
- `backend/src/test/resources/application-ci.properties`: configuración ficticia para las pruebas.
- `docker/qa-db/Dockerfile`: PostgreSQL con la base actual B9 y el seed qa-base-v2.
- `ci/verificar_imagen_qa.py`: validación del seed, arranque del backend, Premium, cuidado compartido, SMTP con Mailpit y persistencia.
- `ci/verificar_premium_qa.py`: nueve escenarios por HTTP del backend empaquetado; usa datos y JWT sintéticos exclusivos del entorno aislado.
- `ci/verificar_cuidado_qa.py`: gestión, cupo Free, visibilidad y revocación por HTTP; consulta de cualquier fecha, confirmación diaria para todos los perfiles e indicadores temporales. Verifica correos en Mailpit. Usa cuentas sintéticas y retira sus recordatorios y vínculos antes de limpiar las cuentas.
- `ci/verificar_recordatorios_qa.py`: alta finita e indefinida, renovación por reinicio, reintento sin duplicados, confirmación por ocurrencia, edición, pausa, reactivación, borrado lógico y permisos Familia/Cuidador. Se ejecuta desde el verificador de imágenes antes de publicar.

## Configuración en GitHub y Docker Hub

1. En Docker Hub, utilizar el repositorio `estebancandioti/mismascotas-backend`
   existente. Crear un **Personal Access Token** con permisos de lectura y
   escritura; no hace falta permiso de borrado. No usar la contraseña de la cuenta.
2. En GitHub, abrir `EstebanCandioti/MisMascotas` → **Settings → Secrets and
   variables → Actions**.
3. En **Variables → New repository variable**, crear
   `DOCKERHUB_USUARIO` con valor `estebancandioti`.
4. En **Secrets → New repository secret**, crear `DOCKERHUB_TOKEN` y pegar el
   token de Docker Hub. No guardarlo en el repositorio, Compose ni este documento.
5. Verificar en **Settings → Actions → General** que Actions esté habilitado y
   permita las acciones de GitHub y Docker utilizadas por el workflow.

No se necesitan credenciales de Supabase, Mercado Pago ni correo para la pipeline.
Las únicas credenciales externas son las de publicación en Docker Hub.

## Cuándo se ejecuta

| Disparador | Pruebas | Publicación |
| --- | --- | --- |
| PR dirigida a `backend`, con cambios relevantes | Sí | No |
| Push a `backend`, con cambios relevantes | Sí | Solo si pasan |
| Ejecución manual desde `backend` | Sí | Solo si pasan |
| Ejecución manual desde otra rama | Sí | No |

Los cambios relevantes son `backend/`, `DB/`, `ci/` y el propio workflow.
GitHub muestra **Run workflow** cuando el workflow está disponible en la rama
predeterminada; hasta entonces una PR dirigida a `backend` permite verificarlo.
La PR verifica los cambios sin fusionarlos ni publicar imágenes en Docker Hub.

## Verificación y aislamiento

El job matricial `pruebas` ejecuta los grupos A y B en paralelo, con un máximo de
dos runners. Cada runner crea su propio proyecto Compose `mismascotas-ci`, sin usar la base
de desarrollo ni el proyecto `mismascotas-qa`. Usa el puerto local 35437 y comienza
vacío. Tras esperar disponibilidad TCP, las pruebas de Spring inicializan estructura
y catálogo mediante Flyway, antes de validar JPA. PostgreSQL persiste solo durante el job; el cierre elimina sus
volúmenes temporales. Los runners no comparten puertos, redes ni volúmenes: ambos
pueden usar el puerto 35437 sin conectarse a los datos del otro grupo. Dentro de
cada grupo las clases continúan ejecutándose secuencialmente, en JVM nuevas.

La distribución inicial se basa en los reportes de la ejecución del commit
`11ff48f8d0af6413c64943c709653079a7021c17`: 48 clases en A (109,773 s acumulados)
y 10 en B (105,203 s). Estos tiempos no incluyen preparación, compilación ni Docker;
no constituyen una predicción de la duración total. La selección exacta está en
`strategy.matrix.include` del workflow. A conserva el patrón `*Tests`, de modo que
las nuevas clases con ese sufijo siguen incorporándose automáticamente. Las nuevas
integraciones `*PostgresIT` deben agregarse explícitamente a uno de los grupos,
como se hacía en la selección anterior.

`SPRING_CONFIG_LOCATION=classpath:/` excluye los archivos locales externos durante
las pruebas. `JAVA_TOOL_OPTIONS=-Duser.timezone=UTC` fija la zona de las JVM de
pruebas; las reglas de negocio siguen usando sus zonas explícitas.
La configuración `ci` usa credenciales ficticias, desactiva los procesadores
periódicos y dirige MP/correo a localhost sin servicios externos. Las pruebas
del ciclo sustituyen Mercado Pago por un proveedor simulado. No se realizan
cobros ni se envían correos externos. `CuidadoCorreoPostgresIT` usa el listener real con transporte SMTP simulado.

Antes de crear PostgreSQL, cada grupo ejecuta `bash ci/preparar_maven.sh`.
Este paso prepara la versión definida en el wrapper y muestra su diagnóstico de
descarga. Hace hasta tres intentos de 60 segundos, con esperas de 5 y 15 segundos;
si un proceso no termina, se fuerza su cierre 5 segundos después del límite.
Si no logra preparar Maven, el job falla antes de ejecutar las pruebas.
Esto permite recuperarse de una descarga temporalmente fallida sin ocultar el
error. No cambia la versión de Maven ni reintenta pruebas fallidas.

El verificador de imágenes usa cuentas y JWT sintéticos exclusivos de CI. Los
tokens incluyen `versionSesion=0`, la versión inicial de esas cuentas según V15.
Antes de verificar Premium, comprueba por HTTP que un token sin versión y otro
con versión distinta reciben `401 / NO_AUTENTICADO`. No se relaja el filtro JWT.

Cada grupo ejecuta (con `SELECCION_PRUEBAS` tomado de su elemento de la matriz):

```bash
cd backend
bash mvnw -B -ntp -DreuseForks=false "-Dtest=$SELECCION_PRUEBAS" verify
```

La unión de los grupos conserva las clases `*Tests` y las 17 integraciones
PostgreSQL de la selección anterior: ciclo, migraciones, consulta, cancelación,
primer cobro, mascotas, usuarios, álbumes, foto de perfil y badges Premium,
base/gestión/permisos/correos de cuidado compartido, exportación PDF y las dos
clases de verificación y límites 2FA. Las integraciones condicionadas por variables se habilitan con `RUN_POSTGRES_CICLO_IT`,
`RUN_POSTGRES_MIGRACIONES_IT`, `RUN_POSTGRES_CONSULTA_IT`,
`RUN_POSTGRES_PRIMER_COBRO_IT`, `RUN_POSTGRES_PREMIUM_IT` y `RUN_POSTGRES_CUIDADO_IT`, todos en `true`.
Se verifican concurrencia e idempotencia de cobros y vencimientos, rollback de
auditoría y coherencia del Premium efectivo entre perfil, suscripción y cupo.
Las demás clases `*PostgresIT` no están incluidas en esta selección.

Solo cuando ambos grupos pasan, el job `verificar` construye ambas imágenes sin
publicarlas y ejecuta
`ci/verificar_imagen_qa.py`. Verifica la estructura actual, los datos ficticios,
el registro de baseline V9 sin ejecutar V1–V9, el arranque del backend y que un
usuario agregado persista después de recrear el contenedor DB. También recorre
nueve casos Premium: Free, manual, mensual, anual, cancelada, pausada, vencida,
pago sin fecha y fecha futura sin pago aprobado. Compara los dos GET con el alta
de una sexta mascota y prueba aislamiento entre cuentas. Son fixtures SQL locales;
no se envían notificaciones ni cobros a MP. Las sesiones completas se verifican en
`UsuarioPremiumPostgresIT`; esta comprobación Docker firma JWT con la clave ficticia
de ese contenedor. Las fixtures se retiran antes de comprobar persistencia.
También inicia `axllent/mailpit:v1.31.5` en la misma red temporal. El backend entrega por SMTP a ese contenedor; se comprueban destinatarios, contenido y enlaces mediante su API. No se usa un proveedor externo. Los puertos efímeros de backend y Mailpit se publican exclusivamente en `127.0.0.1`; los recursos llevan etiquetas únicas y se eliminan al finalizar. Si falla, no se habilita la publicación.

Se conserva una JVM nueva por clase como precaución ante la interferencia histórica
entre el logging de las pruebas MVC y las comprobaciones de privacidad del cliente
HTTP. La reutilización de JVM se evaluará por separado: este cambio modifica solo
la distribución de las pruebas. No se
silencian fallos ni se omiten pruebas fallidas para publicar.

Los informes Surefire se conservan como artefactos separados durante 14 días, también ante
fallo: `pruebas-backend-A-<sha>-<intento>` y `pruebas-backend-B-<sha>-<intento>`.
El sufijo de intento evita colisiones al reejecutar jobs. `fail-fast: false` permite
que el otro grupo termine y conserve sus informes si uno falla.
El control `Pruebas con PostgreSQL aislado` conserva su nombre anterior y falla
explícitamente si algún grupo falla, se cancela o se omite. `publicar` sigue
dependiendo de ese control y de la verificación de imágenes. Los SHA de las acciones
están fijados para identificar las implementaciones usadas.

## Comparar tiempos en una PR

1. Guardar los tiempos del workflow anterior: total, paso Maven y pasos Docker.
2. Subir el cambio del workflow a la rama de la PR. El push genera una ejecución
   nueva con los dos grupos; reejecutar una corrida anterior conserva su commit
   y no incorpora este cambio.
3. En Actions, abrir la nueva ejecución. Comprobar que ambos grupos comiencen en
   paralelo y que `verificar` espere a los dos. Descargar ambos artefactos y
   comprobar la unión de resultados; para la referencia inicial son 897 pruebas.
4. Comparar el tiempo total y la duración de cada grupo. Los tiempos paralelos no
   se suman para medir la espera del usuario. Registrar también las esperas por
   runner y los aciertos de caché.
5. Para repetir una medición del mismo commit, abrir la ejecución de la PR y usar
   **Re-run all jobs**. Preferir varias mediciones con caché comparable. El total
   puede consumir más minutos de runners aunque la espera sea menor.

Referencia: [Reejecutar workflows y jobs](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs).

## Validación de la división en dos grupos

Validación local del 29/11/2026, en Windows y Java 21, con dos copias temporales
del repositorio y dos PostgreSQL descartables ejecutados simultáneamente:

| Grupo | Clases | Pruebas | Fallos / errores / omisiones |
| --- | --- | --- | --- |
| A | 48 | 649 | 0 / 0 / 0 |
| B | 10 | 248 | 0 / 0 / 0 |
| Total | 58 | 897 | 0 / 0 / 0 |

Se usaron las selecciones y variables de CI del workflow, JVM nuevas por clase y
`mvnw verify`. Los contenedores creados para la validación se retiraron al terminar.
Se comprobó que la unión de clases coincide con la selección anterior, sin clases
duplicadas. `actionlint` 1.7.7 validó el workflow y se comprobó que la puerta de
verificación acepta `success` y rechaza `failure`, `cancelled` y `skipped`.
Las verificaciones Docker y el job de publicación conservan sus pasos anteriores.
Esta validación no sustituye una ejecución del workflow en GitHub; la comparación
de rendimiento y la verificación de imágenes en el nuevo job quedan pendientes
de subir el cambio y ejecutarlo en la PR.

## Configuración local y credenciales

Las claves permanecen en `backend/src/main/resources/application.properties`,
en la misma ruta y con los mismos valores locales. Ese archivo deja de estar
versionado y se excluye del contexto Docker. Git mostrará su retirada del índice,
pero el archivo no se borra del disco. No se agrega un `.env` ni un script para
iniciar Spring Boot. El archivo externo `backend/config/application.properties`
preexistente no recibe copias nuevas de las claves de MP.

`backend/configuracion/application.properties` es la plantilla pública, con
variables y sin claves locales. La pipeline la copia a la ruta de recursos antes
de compilar. Docker hace esa misma copia durante su build, usando únicamente la
plantilla: el archivo local nunca se envía al contexto de construcción.

En un checkout nuevo para desarrollo, copiar la plantilla una sola vez a
`backend/src/main/resources/application.properties` y completar los valores
locales. Después se arranca el backend normalmente desde el IDE. No volver a
agregar ese archivo a Git con `git add -f`.

El perfil `ci` está únicamente en recursos de prueba y no viaja dentro del JAR.
El control de propiedades es acotado: no sustituye una revisión de secretos del
resto del repositorio ni del historial antes de subir los cambios acumulados.

## Publicación y trazabilidad

Tras verificar pruebas e imágenes, otro job publica para `linux/amd64`:

```text
estebancandioti/mismascotas-backend:sha-<commit-completo>
estebancandioti/mismascotas-db-qa:sha-<commit-completo>
```

El resumen del workflow informa ambas etiquetas y digests. Las imágenes incluyen la revisión
Git como etiqueta OCI. No se sobrescribe la entrega histórica `qa-2026.10.25-01`.
Que una imagen se publique no actualiza contenedores ejecutándose en las PC de QA.

## Flyway y siguientes pasos de distribución

La imagen propia de PostgreSQL seguirá sirviendo para instalaciones nuevas y
datos ficticios iniciales. Los volúmenes existentes se actualizarán mediante
migraciones versionadas; cambiar la imagen no reaplica los SQL de inicialización.

Ya se incorporaron la base actual B9, V1 a V9 y una adopción de QA condicionada a sus estructuras conocidas
y pruebas de conservación, rechazo de esquemas desconocidos, checksums y reanudación
tras fallos. El contrato completo está en [flyway_qa.md](flyway_qa.md).
Flyway permanece desactivado en desarrollo local.

Antes de promover una entrega nueva a QA falta:

1. Integrar y subir los cambios revisados para ejecutar la pipeline en GitHub.
2. Definir la promoción al canal `qa` y ajustar el Compose/README de la nueva
   entrega para que los comandos actuales descarguen y apliquen la actualización.
   Ese Compose deberá habilitar `FLYWAY_ENABLED=true` y, para la adopción inicial,
   `MIGRACIONES_ADOPTAR_BASE_QA=true`.
3. Verificar por separado el esquema de Supabase, que ya tiene cambios manuales,
   antes de habilitar Flyway allí. No usar la adopción de QA para ese esquema.

La alineación se refiere al esquema de la aplicación y sus catálogos, no a copiar
usuarios, mascotas o pagos entre Supabase y cada tester. Las migraciones no deben
reiniciar el seed sobre volúmenes existentes. No se usa `down -v` para actualizar QA.

## Referencias oficiales

- [Publicar imágenes con GitHub Actions](https://docs.github.com/en/actions/tutorials/publish-packages/publish-docker-images).
- [Inicialización de PostgreSQL en Docker](https://hub.docker.com/_/postgres#initialization-scripts).
- [Historial de migraciones de Flyway](https://documentation.red-gate.com/flyway/flyway-concepts/migrations/flyway-schema-history-table).

## Validación local de esta preparación — 23 de noviembre de 2026

- Workflow validado con actionlint 1.7.7, sin errores.
- Compose de CI validado y PostgreSQL temporal inicializado correctamente.
- Selección de CI con Flyway: **481 pruebas, 0 fallos, 0 errores, 0 omitidas**;
  incluye las 19 de `SuscripcionCicloPostgresIT` y las diez de
  `MigracionesPostgresIT`, contra PostgreSQL real.
- Control de configuración: verificados cinco casos de aceptación/rechazo con
  valores ficticios, sin imprimir los valores detectados.
- Imagen Docker construida y arrancada contra esa base temporal: endpoint
  protegido devuelve HTTP 401, como espera el paquete QA.
- JAR de la imagen contrastado con la plantilla pública: no contiene las claves
  locales de MP ni el perfil de pruebas `application-ci.properties`.

Estos resultados corresponden a la verificación local anterior a la primera PR.
La imagen DB inicial se publicó separadamente como `qa-2026.11.23-base-v2`; los detalles
y su digest están en [imagen_db_qa.md](imagen_db_qa.md). Las ejecuciones posteriores
de GitHub se consultan en Actions y en los checks de la PR. La variable y el secreto
de publicación ya fueron configurados por el usuario.
