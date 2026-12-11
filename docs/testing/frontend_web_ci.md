# CI del frontend web: contratos y casos límite

## Decisiones de alcance

- Comparar las declaraciones TypeScript con los DTO JSON públicos del backend. No se agrega Zod ni validación de respuestas en ejecución.
- Posponer explícitamente ocho pruebas que entregan respuestas incompatibles del backend. Permanecen visibles como omitidas; no se cuentan como aprobadas.
- Por decisión posterior de Esteban, posponer hasta después del MVP el alta pendiente tras deshabilitar `usePets`. El hook se usa con `true` en la aplicación y se desmonta al salir: no hay un recorrido actual que active la transición ensayada. Se conserva la prueba con `it.skip` y siguen activas las pruebas de aislamiento entre sesiones.
- Requests: comprobar compatibilidad, permitiendo que el frontend exija más campos o admita menos valores que el servidor. Una unión por tipo/modalidad puede omitir campos que no le corresponden. No puede omitir campos obligatorios ni aceptar null donde el servidor lo rechaza.
- Responses: comprobar nombres, tipos JSON normalizados y la política revisada de nulabilidad/omisión. UUID y fechas Java se comparan con string; números Java con number. Las uniones de literales se comparan por su tipo JSON, sin afirmar que esto valida todos los valores de enums, fechas o rangos.
- Excluir `fotoPerfilInformada` mediante `@JsonIgnore`. Comparar los tipos de transporte anteriores al enriquecimiento local (`mascotaNombre`), y la respuesta de preautenticación anterior al plazo local (`reenvioDisponibleEn`).
- TypeScript estricto y `exactOptionalPropertyTypes`: propiedades, argumentos, retornos, null y ausencia. ESLint exclusivamente para elementos sin usar. No se amplía el lint a reglas de estilo.
- Conservar las pruebas funcionales aunque fallen. Este trabajo no corrige funcionalidades ni cambia criterios para poner la CI en verde.

## Backend de referencia y límites del lector

La CI descarga el backend del mismo repositorio en una carpeta separada, fijado al commit `f0503a4e41bf105a884c4205d014cad6e6132c2f`. Se evita comparar con la copia antigua del backend que existe en la rama del frontend. Actualizar `BACKEND_REF` deliberadamente al adoptar un nuevo contrato; las modificaciones posteriores del backend no se verifican automáticamente contra este snapshot.

Localmente definir `FRONTEND_BACKEND_DIR` apuntando a la carpeta `backend`. Se conserva `MASCOTAS_BACKEND_DIR` por compatibilidad. El fallback `../backend` solo es apropiado si esa copia corresponde al contrato elegido.

El lector admite los records y escalares usados actualmente, más objetos anidados declarados explícitamente en la política del DTO. Rechaza estructuras, renombrados o políticas JSON no soportadas en vez de ignorarlos. La nulabilidad de las respuestas se declara por DTO en los archivos de prueba: Java por sí solo no expresa todas esas garantías. Esa política debe revisarse junto con el backend. No se ejecuta Jackson ni un servidor real: no son pruebas de integración entre frontend y backend.

## Cobertura por módulo

Se comparan los 18 DTO de los módulos existentes y el formato público ErrorResponse de Cuenta. DELETE /usuario/me no tiene DTO de entrada ni cuerpo de éxito. El código afectado se revisa con TypeScript/ESLint.

| Módulo | Pruebas funcionales y límites implementados |
|---|---|
| Autenticación | Registro/login/verificación/reenvío/estado/refresh/logout/perfil; ceros iniciales del código, intentos y espera cero, conversión segundos→milisegundos, persistencia del plazo, preautenticación anterior sin metadatos y limpieza de sesión. Además se conserva la suite existente de 27 casos. |
| Cuenta — WEB-AUT-04 | Confirmación exacta, cancelación, bloqueo y duplicados; integración Configuración → diálogo → hook → cliente HTTP → sesión; 204 Free/Premium, 409/500 con acceso conservado y reintento, conexión perdida, contrato de errores, descarte de datos privados y respuesta tardía, rechazo de otras sesiones y un solo refresh fallido. HTTP simulado; no acredita revocación real ni cancelaciones de MP. |
| Mascotas | Formularios, nulos admitidos, campos vacíos, límites de texto/peso/edad/fechas, CRUD y errores HTTP, identificación por ID, listado/detalle, edición/borrado, permisos visibles y recarga única. Se conservan los fallos detectados anteriormente. |
| Eventos clínicos | Cuatro tipos de request, campos opcionales omitidos, peso mínimo 0,01 y máximo 300; rechazo de valores fuera de rango y día futuro; medicación sin dosis, consulta sin diagnóstico, cambio de tipo sin arrastrar campos, reintento, asociación por ID y orden cronológico sin mutación. |
| Recordatorios | Tres modalidades por API, programación completa y null, serie sin ocurrencia y ocurrencia con ID/fecha; estados, confirmación/desmarcado de únicos y borrado. Formulario de únicos: ahora/pasado/futuro, título vacío, mascota ausente u homónima y reintento. Presentación/orden según fecha efectiva de ocurrencia. |
| Álbumes | CRUD, listado vacío, descripción null, cero fotos, Unicode, nombre obligatorio y límite 150, mascota ausente, asociación conservada al editar, cancelación y reintento. |
| Fotos | Consulta/alta/borrado, lista vacía, formato y autor null, URL con parámetros, URL vacía/incompleta, límite de formato 20, cancelación y reintento. |

Cada módulo tiene pruebas HTTP con fetch simulado: método, ruta, cuerpo, autenticación, retorno y errores 400/403/404/409/500 y desconexión. No se simulan respuestas con tipos incorrectos en las nuevas pruebas.

## Cobertura que no se afirma

- No se prueban aquí permisos reales, PostgreSQL, correo, pagos, almacenamiento, red ni un backend en ejecución. Los errores HTTP se simulan: se verifica su tratamiento por el cliente, no que el servidor aplique sus reglas.
- No hay cobertura funcional completa de calendario, cuidado compartido, suscripciones/pagos, badges, auditoría, configuración fuera de la desactivación de cuenta ni aplicaciones nativas. Algunas pantallas son maquetas; TypeScript/ESLint pueden revisarlas sin que eso equivalga a probar sus casos de uso.
- Recordatorios: no se cubre la selección de una ocurrencia para confirmar/desmarcar desde la web. Las firmas actuales no reciben `idOcurrencia`. Tampoco se afirma cobertura de un formulario de recurrencias: el formulario actual crea únicos.
- Los tests de formularios verifican datos entregados a `onSave`; los de API verifican la serialización HTTP por separado. No reemplazan un recorrido completo en navegador.
- Las reglas de permisos y de eliminación con discrepancias documentales de Mascotas quedan pendientes de confirmar en sus incidencias; una aserción fallida no demuestra por sí sola una vulnerabilidad del servidor.

## Pipeline

Archivo: `.github/workflows/frontend-web.yml`. Se ejecuta en cada push a la rama `frontend`, sin filtro de rutas: incluye pushes que solo cambian documentación u otros archivos. También admite disparo manual cuando el workflow esté disponible en GitHub. No se dispara por PR ni por push a otras ramas. Una ejecución anterior de la misma rama se cancela si llega un push nuevo. No publica imágenes ni despliega.

Una instalación con `npm ci`, caché de descargas npm, dos workers de Vitest, un único build. TypeScript, ESLint, tests y build conservan sus códigos de error. Los pasos posteriores y la subida del informe se ejecutan aunque falle una comprobación anterior; el resultado final del job sigue siendo fallido.

Node fijado a 22.19.0 para reproducir el entorno local. Las acciones oficiales usan su versión mayor v7. El build invoca los wrappers con `bash`, porque los archivos están guardados con modo 100644 y no tienen permiso ejecutable en Git.

El resumen de Actions distingue TypeScript, lint, autenticación existente y build, y muestra conteos Vitest por módulo más los fallos desplegables con su detalle. Artifact `pruebas-frontend-web-<ejecución>-<intento>`: `index.html` autónomo, JSON, JUnit, resumen y logs; retención 14 días. La carpeta oculta se incluye expresamente según la [documentación de upload-artifact](https://github.com/actions/upload-artifact#uploading-hidden-files), limitada a los informes.

## Uso local

Desde `frontend-web`, en PowerShell:

```powershell
$env:FRONTEND_BACKEND_DIR = 'D:/AAAIES/PP 2/backend'
npm run typecheck:web
npm run lint:web
npm run test:web:reporte
npm run test:auth
npm run build:windows
node scripts/resumen-pruebas-web.mjs
npm run reporte:web:ver
```

Abrir http://127.0.0.1:51206/ para el informe HTML, o descargar el artifact y abrir su `index.html`. En la vista de pruebas, filtrar `Fail` y `Only Tests`, y seleccionar un módulo/archivo para ver Expected/Received. `npm run test:web -- tests/recordatorios` ejecuta solo ese módulo; `npm run test:web:ui` abre la interfaz interactiva.

La suite de Mascotas y sus comandos anteriores siguen disponibles. Su contrato ahora utiliza el mismo criterio de compatibilidad acordado para todos los requests.

## Validación local final — 5 de diciembre de 2026

| Comprobación | Resultado |
|---|---|
| Contratos declarados | 131 aprobadas, 0 fallidas |
| Vitest completo | 347 casos: 328 aprobados, 11 fallidos, 8 omitidos; 53,26 s en Windows en la última ejecución |
| Autenticación existente | 27 aprobados |
| ESLint | Aprobado |
| TypeScript | 5 errores en `features/auth/auth-context.tsx`: se asigna undefined a propiedades opcionales que no admiten ese valor explícito |
| Build de producción | Aprobado en Windows y en Linux (`node:22.19.0-bookworm-slim`), con instalación limpia de 765 paquetes en 41 s. Esto no equivale a haber ejecutado las acciones remotas de GitHub |
| Sintaxis del workflow | Aprobada con actionlint |

| Módulo Vitest | Aprobadas | Fallidas | Omitidas |
|---|---:|---:|---:|
| Autenticación | 49 | 0 | 0 |
| Mascotas | 103 | 10 | 8 |
| Eventos clínicos | 54 | 0 | 0 |
| Recordatorios | 61 | 1 | 0 |
| Álbumes | 32 | 0 | 0 |
| Fotos | 29 | 0 | 0 |

Los 10 fallos de Mascotas son los funcionales ya conocidos: alta pendiente tras deshabilitar; bloqueo visible de foto Free; edición directa del peso; omisión de foto sin cambios; acciones de propietario en mascota compartida; respuesta tardía en detalle; advertencia a cuidadores; exportación previa al borrado; presentación de edad con fecha inválida y futura. Algunas expectativas requieren resolución de negocio según el plan anterior.

El nuevo fallo de Recordatorios muestra que `sortReminders` usa el inicio histórico de la serie en lugar de `fechaProgramada` de su ocurrencia, pese al contrato documentado en `docs/recordatorios_api.md` del backend. Se conserva sin corregir la lógica.

La CI preparada quedaría roja por los errores indicados. No se han omitido esos fallos ni habilitado `continue-on-error`. La validación local anterior fue seguida por la publicación y ejecución remota descritas abajo.

Evidencia final: [validaciones.json](evidencias/frontend-web-2026-12-05/validaciones.json), [resumen por módulo y fallos](evidencias/frontend-web-2026-12-05/resumen.md), JSON de Vitest en la misma carpeta. Los logs se conservan localmente y se adjuntan en los artifacts de CI; no se versionan. El informe HTML generado está en `frontend-web/.vitest/web/index.html`, fuera del versionado.


## Publicación y primera ejecución en GitHub

Publicado en `frontend` mediante el commit `ee0d9a3fd046171bab3538e0c064a491613a1696`. Se incluyeron las actualizaciones locales de autenticación y tipos aprobadas por el usuario y la recarga única ya acordada; no se publicaron las distribuciones QA ni los ZIP pendientes.

El push disparó automáticamente la [primera ejecución](https://github.com/EstebanCandioti/MisMascotas/actions/runs/47576908098). Instalación, ESLint, 27 pruebas existentes de autenticación, build, resumen y subida del artifact terminaron correctamente. TypeScript informó los mismos cinco errores de autenticación. Vitest repitió exactamente el resultado local: 328 aprobadas, 11 fallidas y 8 omitidas de 347 casos.

El job terminó fallido por esas comprobaciones. El artifact `pruebas-frontend-web-1-1` contiene el resumen, HTML, JSON, JUnit y logs. La [evidencia remota](evidencias/frontend-web-2026-12-05/primera_ejecucion_github.json) registra el resultado. `validaciones.json` conserva el snapshot de las comprobaciones locales anteriores a esta publicación.


## Incorporación de WEB-AUT-04

La cobertura de Cuenta se ejecuta mediante los comandos y disparadores existentes. El resumen incluye
la fila **Cuenta — WEB-AUT-04** y mantiene visibles todos los fallos de otros módulos.
La descarga parcial del backend incluye ahora `Exception`, además de `DTO`, para comparar `ErrorResponse`.
No se cambió `BACKEND_REF`, que sigue fijado a `054e191ceaebcf5a7b661e65fd14457be64f6a24`, ni los disparadores del workflow.

Para ejecutar solamente el ticket:

```powershell
$env:FRONTEND_BACKEND_DIR = 'D:/AAAIES/PP 2/backend'
npm run typecheck:web
npm run lint:web
npm run test:web -- tests/cuenta
```

Para generar el informe completo que usa la pipeline:

```powershell
npm run test:web:reporte
npm run resumen:web
```

El detalle de criterios, límites, resultados iniciales/finales y fallos conservados se registra en
[WEB-AUT-04: cobertura y resultados](web_aut_04.md). Esta incorporación no cambia funcionalidades
para hacer pasar las pruebas. La validación local no equivale a publicar ni ejecutar una nueva corrida en GitHub.


Resultado de la incorporación WEB-AUT-04: **28 casos de Cuenta aprobados**; suite completa con **356 aprobados, 11 fallidos y 8 omitidos**. TypeScript y ESLint aprobados, 27 casos existentes de autenticación aprobados. No se agregaron fallos frente a la línea base. Evidencia y comandos en [web_aut_04.md](web_aut_04.md).


## Postergación de la prueba de alta tras deshabilitar el hook

Esteban decidió dejar para después del MVP la prueba
`un alta pendiente no repuebla la lista después de deshabilitar el módulo`.
No se elimina ni se considera aprobada: queda explícitamente omitida, con el motivo junto al caso.
La revisión encontró una única llamada de producción: `usePets(true)` dentro del árbol privado.
Al cerrar sesión se desmonta ese árbol; el logout/login con un alta pendiente no mezcló los datos
entre cuentas en la reproducción controlada. El fallo se reprodujo únicamente al forzar la reutilización
de la misma instancia con habilitación cambiante.

Esta decisión no corrige el comportamiento del hook y debe revisarse si se introduce una acción que
lo deshabilite sin desmontarlo. Los resultados históricos de las secciones anteriores no se reescriben;
el nuevo skip se suma a las ocho omisiones acordadas previamente.


## Integración de avatares y foto de mascota

La CI adopta backend `f0503a4e41bf105a884c4205d014cad6e6132c2f` y descarga también `backend/src/main/resources/catalogos`. El test de catálogo compara IDs y etiquetas completos y verifica recursos locales. No congela para siempre la cantidad de opciones en ocho.

`MascotaRequestDTO.cambioImagen` se compara recursivamente contra las variantes reales del campo TypeScript; no se comprueba un alias desconectado. La política revisada declara tipo obligatorio, null de intención prohibido, creador delegado e inclusión NON_NULL del DTO anidado. El lector no deduce la semántica de los switch del constructor Java: las formas JSON se verificaron además con el backend y los tipos negativos TypeScript. No se agrega validación general de respuestas en ejecución.

La cobertura ejecutada de esta integración está en [resultados web de avatares](resultados_avatares_web_2026-12-06.md). TypeScript, ESLint, autenticación y build aprueban; Vitest conserva siete fallos históricos y nueve omisiones acordadas. No se declara verde la pipeline completa ni se agregan skips para ocultar errores.

## Permisos por mascota: actualización 2026-12-07

La suite descubre tests/permisos y el resumen presenta Permisos por mascota. Se incorpora Entity al checkout del backend fijado para verificar el enum PerfilCompartido junto con los DTO de cuidado compartido. No hay un nuevo job ni una instalación o build adicional.

Evidencia local: 86 casos nuevos aprobados, coincidentes en JSON y JUnit; suite completa con 535 aprobados, seis fallos anteriores y nueve omitidos. Tipos, lint, 27 pruebas Node de autenticación y build Windows pasan. GitHub Actions remoto no fue ejecutado ni publicado como parte de esta entrega. [Detalle y trazabilidad](permisos_mascotas_web_2026-12-07.md).

## Regresiones de selección de mascota y lectura de fotos: 2026-12-07

Las 31 pruebas incorporadas en d3f2ee5 ya forman parte de la suite web por sus rutas en tests/recordatorios, tests/fotos y tests/permisos. El workflow de la rama frontend conserva una única ejecución de npm run test:web:reporte.

Después de generar el informe se ejecuta npm run test:web:verificar-regresiones. scripts/regresiones-ci.json enumera los 31 casos requeridos de cuatro archivos; scripts/verificar-regresiones-ci.mjs comprueba que cada caso figure una sola vez y tenga estado passed. Admite más pruebas además de ese mínimo. Ausencia, omisión, fallo o informe inválido producen código 1; no basta con que exista el archivo de pruebas. Al renombrar intencionalmente un caso, actualizar también su entrada del manifiesto.

La verificación corre aunque el paso de la suite completa haya fallado, salvo cancelación o fallo de instalación. No oculta los seis fallos anteriores: el paso de pruebas sigue fallando y no usa continue-on-error. El resultado de esta comprobación aparece en el resumen y su log queda incluido en el artefacto ya existente. Se conserva BACKEND_REF y los disparadores actuales de frontend; no se añade un segundo job, instalación ni build.

Para comprobarlo localmente desde frontend-web, después de generar resultados.json:

```powershell
npm run test:web:verificar-regresiones
```

El verificador admite como argumento opcional una ruta de informe para validar casos negativos sin alterar el informe real. Esta entrega solo modifica y guarda configuración local; no ejecuta workflows remotos ni publica en GitHub.

Validación local de esta incorporación: 31/31 casos detectados y aprobados en el informe real; siete escenarios de comprobación con salidas esperadas (informe real, rutas Windows, archivo ausente, caso ausente, caso omitido, caso fallido e informe sin resultados). YAML y sintaxis de ambos scripts validados. Se verificó que el paso de Vitest no use continue-on-error y que el guard no duplique la ejecución.


## Descarga del historial clínico antes de eliminar

Se agregan al manifiesto obligatorio las 29 pruebas de `tests/eventos-clinicos/exportacion.test.ts`, `tests/eventos-clinicos/descarga.test.ts` y `tests/mascotas/eliminacion-historial.test.tsx`. Comprueban la respuesta PDF como Blob, los errores JSON, la renovación ante 401, la cancelación, la liberación de URLs temporales, el nombre de archivo basado en la mascota y la exclusión de descarga y eliminación simultáneas.

La suite completa ya descubre estos archivos. Se conserva una sola ejecución de Vitest; el paso posterior verifica 60 casos requeridos en 7 archivos (los 31 anteriores y los 29 de esta integración). Cualquier caso ausente, omitido o fallido hace fallar esa comprobación. El resumen y el nombre del paso ahora incluyen la descarga PDF.

Los tres fallos funcionales pendientes (dos de edad y uno de orden de ocurrencias) siguen haciendo fallar la suite completa. La comprobación adicional no los oculta ni convierte CI en aprobada. No se cambian los disparadores, la referencia del backend ni los permisos del workflow.

Validación local actualizada: 60/60 regresiones aprobadas; se comprobó el rechazo de una suite PDF ausente y de un caso PDF omitido. Suite completa: 615 casos, 603 aprobados, 3 fallidos conocidos y 9 omitidos. Tipos, lint, YAML y sintaxis de los scripts aprobados.


## Alcance acordado de edad y orden de recordatorios — 2026-12-08

Por decisión de Esteban se omiten los dos casos que inyectan directamente `2026-02-30` y una fecha futura en la función de presentación de edad, sin pasar por las validaciones del formulario y el backend. Se conservan explícitamente como omitidos; no se consideran correcciones ni pruebas aprobadas. No se agregan validaciones duplicadas ni se deshabilitan pruebas de permisos, formularios o respuestas HTTP.

El orden de recordatorios usa `fechaProgramada` cuando existe y, en su ausencia, `fechaHoraInicio`. Se conserva el criterio previo de futuros antes de vencidos y orden ascendente dentro de cada grupo, sin mutar la colección original. La regresión existente de ocurrencias verifica el cambio.

Validación local de esta decisión: suite completa con 604 pruebas aprobadas, 0 fallidas y 11 omitidas (las 9 previas más estos 2 casos). Tipos y lint aprobados.

Se incorporan al manifiesto obligatorio de CI las dos regresiones del ordenamiento: únicos futuros antes de vencidos sin mutar la lista y ocurrencias ordenadas por fechaProgramada. La comprobación posterior exige ahora 62 casos aprobados en 8 archivos; la suite completa sigue incluyendo todos los módulos y las omisiones acordadas.


## Traslado de edad y nacimiento a pruebas de formulario — 2026-12-08

La decisión de omitir los dos casos anteriores se reemplaza por cobertura automatizada de entrada desde PetFormDialog. Se retiran de presentación las dos omisiones y el caso de cadena sin formato, sin modificar petAgeLabel. `tests/mascotas/edad-formulario.test.tsx` incorpora 13 casos con el input real de fecha, botón Guardar y submit directo: fecha inexistente, formato inválido, nacimiento vacío o futuro, edad negativa/fraccionaria/vacía, edad cero, hoy y año bisiesto. Las pruebas verifican tanto el bloqueo de onSave como los valores de los guardados válidos.

La primera ejecución identificó tres fallos en el mismo control: el envío directo guardaba null cuando el calendario había vaciado la fecha inválida y estaba seleccionado el modo Fecha de nacimiento. Se agrega únicamente la comprobación de fecha obligatoria en ese modo; las validaciones existentes de fecha futura y edad negativa no se duplican.

La revisión de otros módulos confirmó que URL inválida, peso fuera de rango y programación de recordatorios ya se prueban desde sus formularios. Se conservan en sus grupos las pruebas de permisos, recuperación de imágenes y unidades desconocidas.

Los 13 casos nuevos forman parte del manifiesto de CI: 75 regresiones obligatorias en 9 archivos. Validación local: 98 pruebas relacionadas aprobadas; tipos y lint aprobados; suite completa de 625 casos, 616 aprobados, 0 fallidos y 9 omitidos previos. No se ejecutó QA manual ni se modificó el backend.


## Formularios de los demás módulos — 2026-12-08

Se agregan 52 pruebas de interacción y envío: 13 de eventos clínicos, 9 de recordatorios, 5 de fotos, 4 de álbumes y 21 de login/registro/2FA. Complementan las pruebas existentes mediante submit directo y botón normal, usando los inputs reales y sin cambiar sus tipos ni reemplazar FormData. Las suites de API, permisos, contratos y presentación conservan su responsabilidad.

La primera ejecución detectó siete rechazos faltantes ante submit directo en autenticación: credenciales incompletas o correo mal formado y códigos con formato inválido. Se corrige checkValidity en el envío de credenciales y la comprobación de seis dígitos en la verificación, preservando ceros iniciales y el bloqueo de envíos concurrentes. Los demás formularios ya rechazaban los datos probados. Una consulta ambigua en el test de recordatorio sin mascota se corrigió en la prueba.

Las 52 pruebas se suman a las 75 regresiones previas: el manifiesto requiere ahora 127 casos aprobados en 14 archivos. Una omisión nueva de autenticación se comprobó como rechazo del verificador. Se mantiene una sola ejecución de Vitest, sin agregar jobs, instalación ni build adicionales al workflow.

Validación local: 52/52 casos nuevos aprobados; tipos y lint aprobados; autenticación previa 27/27; compilación Windows aprobada; suite web completa con 668 aprobadas, 0 fallidas y 9 omitidas previas sobre 677 casos y 55 archivos. No se ejecutaron peticiones contra cuentas reales, QA manual ni workflows remotos.


## WEB-ALB-02 — Nombre Unicode (8 de diciembre de 2026)

Se incorporan 18 casos obligatorios en `tests/albumes/nombre-unicode.test.tsx` al manifiesto `scripts/regresiones-ci.json`. La ejecución completa existente los descubre automáticamente, sin otro job ni una segunda ejecución en CI.

- Alta y edición con 150 y 151 puntos de código: ASCII, tildes y emojis, sin truncamiento.
- Unicode descompuesto conservado sin normalización.
- Método, ruta, Bearer y `mascotaId` en el JSON verificados mediante formulario y cliente API reales, con HTTP simulado.
- `400 / ERROR_VALIDACION` sin `detalles`: mensaje del servidor, conservación de nombre y descripción, reintento y lista anterior intacta.
- Se reemplaza la prueba anterior de truncamiento por rechazo conservando el texto. Los permisos Premium/Familia/Cuidador se verifican con las pruebas existentes.

Para ejecutar localmente los contratos, configurar `FRONTEND_BACKEND_DIR` hacia el backend actualizado: en este entorno `D:\AAAIES\PP 2\backend`. El valor por defecto `../backend` pertenece a otra copia desactualizada. CI ya configura su referencia explícitamente.

## Resultado automatizado
- Suite web con `FRONTEND_BACKEND_DIR` correcto: 686 aprobadas, 9 omisiones previas, 0 fallos (56 archivos).
- 18 regresiones nuevas aprobadas; manifiesto obligatorio de CI: 145/145 en 15 archivos.
- `npm run check:web`: tipos y lint aprobados.
- `git diff --check`: aprobado.
- La primera ejecución completa usó por defecto otra copia antigua del backend; se corrigió la variable de entorno y se repitió la suite completa. No se cambian los contratos para acomodar esa copia.
- QA con backend real pendiente. No se hicieron commit ni publicación.


## QA-MAS-01 — Formularios y HTTP simulado


## Resultado de implementación automatizada — 8 de diciembre de 2026
- T01 adaptada: fixtures de cuentas y mascotas ficticias; ninguna cuenta o base QA modificada.
- T02-T05 con alcance automatizado: 13 casos nuevos aprobados en `tests/mascotas/gestion-formulario-http.test.tsx`, cubriendo A01-A08 y G01-G04 (incluidas variantes Familia/Cuidador y Free/Premium).
- No se detectaron defectos funcionales en los recorridos ejecutados; no se modifica código de producción de mascotas.
- Suite completa con `FRONTEND_BACKEND_DIR=D:\AAAIES\PP 2\backend`: 699 aprobadas, 9 omisiones previas, 0 fallos, 57 archivos.
- Tipos y lint aprobados con `npm run check:web`.
- T06: manifiesto de CI ampliado, 158/158 regresiones obligatorias en 16 archivos. No se agrega otro job ni se repite la suite en la pipeline.
- Control negativo del verificador: un informe ficticio con un caso nuevo en estado pending es rechazado. La evidencia local vive bajo `.vitest/validacion-qa-mas-ci`, ignorada por Git.
- Se mantienen intactos los cambios locales previos de WEB-ALB-02 y la postergación de WEB-ALB-03.
- No se realizaron commit, push ni QA contra backend real. Las reglas efectivas del servidor siguen pendientes de su propia verificación; QA-MAS-01 no se declara cerrado como recorrido con backend real.


## QA-CLI-01 — Historial clínico (8 de diciembre de 2026)

Se incorporan doce casos de `tests/eventos-clinicos/historial-formulario-http.test.tsx` al descubrimiento existente y al manifiesto obligatorio de regresiones. No se agrega un segundo job ni se repite la suite en CI. Cubren tres tipos por propietario/Familia, fecha argentina con cruce de día UTC, filtros y detalle, consulta Cuidador, errores 400/403/500 con reintento y edición/baja con recarga.

Resultado local: 711 aprobadas, 9 omitidas previamente, 0 fallos; 170/170 regresiones obligatorias; tipos y lint aprobados. El control negativo rechaza un caso clínico omitido. La integración aislada con backend es un comando independiente: `python -B scripts/verificar-historial-aislado.py`; siete escenarios aprobados con 125 solicitudes reales. No se configura Docker automáticamente en el workflow web.


## WEB-CUI-01 — Cuidado compartido (08/12/2026)
Se incorpora `tests/cuidado-compartido/**/*.test.{ts,tsx}` al descubrimiento de Vitest web. El manifiesto suma 26 regresiones de pantalla/formulario/HTTP y la compatibilidad del DTO Aceptacion: 197 casos obligatorios en total. El workflow existente ejecuta la suite completa una vez y verifica el informe; no necesita otro job ni dependencias nuevas. El verificador debe rechazar también un caso CUI omitido o ausente.

Los ocho escenarios HTTP reales se pueden repetir localmente con `python -B scripts/verificar-cuidado-aislado.py`; requieren las imágenes Docker locales indicadas por el script y no forman parte del job de frontend. Informe y alcance: [web-cui-01-2026-12-08.md](web-cui-01-2026-12-08.md).


## WEB-CUI-02 — Enlaces y autenticación (08/12/2026)
Tres suites nuevas, descubiertas dentro del módulo existente: retorno-auth (23 casos), enlace-login-http (18) y lectura-invitacion (4). Se suman 45 regresiones obligatorias: 242 casos en 22 entradas del manifiesto. El workflow sigue ejecutando una vez la suite completa y luego contrasta el informe. No se agregan dependencias ni pasos de Docker al job del front.

El ejecutor `python -B scripts/verificar-respuesta-invitaciones-aislado.py` complementa con backend real: seis escenarios que incluyen preautenticación rechazada, 409/410 e idempotencia tras revocación. Requiere las imágenes QA locales y crea/limpia sus propios recursos. No usar estados especiales de la base habitual.


## Publicación de WEB-CUI-01/02 (09/12/2026)
Entrega en `correcciones/frontend-cuidado-compartido`, sin merge a `frontend`. El workflow se ejecuta por push tanto en `frontend` como en esta rama de revisión. La suite incluye las cuatro suites de cuidado compartido (71 casos), junto al contraste del DTO Aceptacion; el manifiesto exige 242 regresiones en total. El resumen agrupa Cuidado compartido como módulo propio, de modo que sus fallos y aprobaciones figuren también en el artifact y resumen de GitHub.

Se conserva el pin `f0503a4e41bf105a884c4205d014cad6e6132c2f` del backend. Las cuentas, credenciales QA y el diagnóstico exploratorio de foco/desconexión quedan en carpetas ignoradas por Git. El posible cierre de sesión ante una desconexión durante refresh se mantiene fuera de estos tickets; no se modificó esa lógica ni se incorporó el diagnóstico a la suite de esta entrega.


## WEB-ALB-02/03 — Varias mascotas y recuerdos (cierre 11/12/2026)
El contrato nuevo se fija en `0a650d7bdda2913e20f807f319ea74de4f02460c`, rama backend `feature/albumes-multiples-mascotas`. La web usa `GET /albumes`, `POST /albumes` con `mascotaIds` y `PUT /albumes/{id}` solo de texto. El lector estático compara tanto arreglos de UUID como los campos de cada `AlbumMascotaResponseDTO`, sin omitir controles de null/ausencia.

La rama `correcciones/frontend-albumes-multiples` se agrega al workflow. El manifiesto exige **306 regresiones en 27 archivos**, incluidas selección múltiple, mascota retirada, homónimos, alta pendiente, respuestas lentas, recuerdos sin fichas activas, nueva sesión, permisos y prioridad de 403/404 sobre fotos paralelas. Se ejecuta la suite completa una vez y se contrasta su informe; no se agrega Docker al job del front.

Resultado local final: **819 aprobadas, 9 omisiones anteriores, 0 fallos, 65 archivos**. TypeScript y ESLint aprobados; 27 pruebas de autenticación aprobadas; `npm run build:windows` aprobado. El verificador exige 306/306 y rechaza un informe al que le falte ALB-M01.

Backend: regresión acumulada de 1.332 casos, con 1.312 aprobados y 20 omitidos de integraciones opcionales de pagos/auditoría que no se habilitaron; cero fallos/errores. La clase modificada `AlbumDescubrimientoPostgresIT` pasó sus 36 casos y ya pertenece al grupo B de la CI backend. No se debilitaron comprobaciones por los errores iniciales de preparación del entorno; se corrigieron perfil y nombre de base y se repitieron esas clases.

Complemento HTTP real: 75 respuestas esperadas con JAR/PostgreSQL exclusivos, registros y 2FA reales. Incluye las dos mascotas eliminadas, login nuevo, Free/Premium, lectura Familia/Cuidador, revocación y abandono. [Evidencia sin tokens](evidencias/web-alb-02-03-2026-12-10.json). [Recorrido manual](../qa-web-alb-02-03.md). No equivale a QA visual ejecutado en navegador.

Los commits permanecen locales. Publicar primero el commit backend y luego la rama web: la CI remota debe poder descargar `BACKEND_REF`. El hook local preexistente de post-commit actualizó el QA habitual del backend con respaldo y preservando el volumen; esa actualización fue posterior a las pruebas aisladas.
