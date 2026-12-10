# QA-MAS-01 — Plan técnico y pruebas para revisión

## Estado y objetivo
Plan aprobado para implementación por Esteban el 8 de diciembre de 2026, con alcance ajustado: pruebas de UI automatizadas con Vitest y React Testing Library y HTTP simulado. Las reglas efectivas del backend se verifican por separado; no se ejecuta QA manual ni se modifican cuentas reales en esta etapa.

Completar la verificación de crear, listar, consultar, editar y eliminar mascotas desde la web; límite Free, excepción Premium y permisos de invitados. Agregar las regresiones faltantes y corregir únicamente defectos reproducidos. La revisión estática no equivale a una ejecución QA aprobada.

## Base revisada
- Rama `frontend`, commit `dcad916`; existen cambios locales de WEB-ALB-02 y documentación de WEB-ALB-03. Conservarlos intactos.
- CRUD en `features/pets/api.ts`, estado confirmado en `use-pets.ts`, contexto en `pets-context.tsx` y formulario compartido en `pet-form-dialog.tsx`.
- Hay pruebas de métodos y cuerpos, navegación al UUID devuelto, errores, eliminación después del éxito, duplicados, imagen omitida y restricciones de Familia/Cuidador. Reutilizarlas, sin duplicarlas.
- El backend de referencia es `D:\AAAIES\PP 2\backend`. MascotaService limita a cinco propias activas, exceptúa Premium y usa la identidad autenticada. GlobalExceptionHandler expone `409 / LIMITE_MASCOTAS_ALCANZADO`.
- La UI ya muestra el mensaje del servidor y mantiene el formulario ante rechazo. No hay evidencia actual que justifique una nueva validación de cupo en el front.

## Decisiones y restricciones
- Usar formularios reales y acciones normales para validar entradas; simular solo la frontera HTTP en la integración automatizada.
- No simular que el front aplica reglas del servidor: una respuesta controlada 409 prueba la reacción de la UI, no el límite real. El conteo Free/Premium y autorización efectiva se verifican contra backend real.
- La ausencia de botones demuestra restricciones de UI; no demuestra rechazo HTTP. Probar las llamadas prohibidas por separado, sin fabricar botones para hacerlas accesibles.
- El PUT es de reemplazo de datos: preservar campos no editados y omitir fotoPerfil/cambioImagen cuando no se cambia la imagen. No exigir un JSON de alta con solo tres claves: se permiten opcionales null.
- No agregar contador o bloqueo local por plan, ni cambiar pagos, contratos backend, avatares, permisos globales o lógica de edades.
- Usar cuentas y recursos QA exclusivos, no restablecer bases ni borrar mascotas preexistentes. Crear y limpiar solo recursos identificados de esta ejecución. No versionar credenciales, códigos 2FA ni tokens.
- Registrar una incidencia independiente por defecto reproducido. Si aparece un defecto fuera de alcance, documentarlo para acuerdo antes de ampliar el trabajo.

## Ajuste aprobado del alcance
Los recorridos de interfaz de Q01-Q09 se trasladan a la suite de formularios y pantallas. Sus escenarios de respuesta se controlan en HTTP: no se certifica el conteo ni la autorización real del backend simulando un 201/403/409.

T01 se resuelve con fixtures ficticias Free/Premium/Familia/Cuidador, sin preparar cuentas ni datos reales. T05 consiste en ejecutar las pruebas de UI y corregir defectos observados. Los casos contra backend real quedan como matriz de referencia pendiente, no como requisito para completar esta implementación automatizada. T06 depende de estas pruebas, sin esperar una ejecución manual.

## Tareas técnicas

| ID | Trabajo | Entregable y criterio medible | Dependencia |
|---|---|---|---|
| T01 | Preparar casos y datos exclusivos | Identificar cuentas Free/Premium/Familia/Cuidador y vínculo vigente, inventario inicial de propias/compartidas, versión web y backend, UUID de recursos creados; sin cambiar cuentas habituales. | Aprobación del plan y entorno disponible |
| T02 | Cubrir rechazo de cupo en la integración del formulario y estado | A01-A02 aprobadas: mensaje exacto del backend, borrador conservado, lista intacta y sin navegación de éxito. | Plan revisado |
| T03 | Cubrir edición completa sin pérdida de datos | A03-A04 aprobadas: modificar solo nombre preserva campos existentes y omite intención de imagen; respuesta confirmada representada. | Plan revisado |
| T04 | Cubrir lectura, baja y rechazo de escritura | A05-A08 aprobadas, reutilizando las pruebas previas de botones y DELETE 204. No hay estado de éxito ni modificación local ante rechazo. | Plan revisado |
| T05 | Ejecutar los recorridos reales y resolver defectos confirmados | Q01-Q09 con esperado/obtenido y evidencia saneada. Cada defecto tiene reproducción y regresión específica; solo entonces cambiar producción si hace falta. | T01; backend y front disponibles |
| T06 | Incorporar regresiones a CI y registrar cierre | A01-A08 obligatorias en el manifiesto actual, suite completa y verificador aprobados, tipos/lint aprobados; informe diferencia automatización, QA real, fallos y pendientes. | T02-T05 |

La implementación puede consistir solo en pruebas y documentación si el comportamiento existente cumple todo. No se prometen cambios funcionales sin un defecto observado. Commit o publicación quedan fuera de este plan hasta indicación del usuario.

## Pruebas automatizadas propuestas

Vitest + React Testing Library. Integración con formulario/pantalla, contexto y cliente API reales según el caso; `fetch` controlado. Sin base de datos ni cuentas reales. Ampliar suites existentes o agregar una suite específica de integración si permite reutilizar preparación sin acoplamientos.

| ID | Preparación y acción | Resultado comprobable |
|---|---|---|
| A01 | Abrir alta, completar nombre/especie y opcionales, Guardar; POST responde 409 con codigo LIMITE_MASCOTAS_ALCANZADO y mensaje, sin detalles. | Mensaje recibido visible, diálogo y todos los campos conservados; botón disponible para reintentar; no navegar ni agregar una mascota. Un envío provoca un solo POST. |
| A02 | Iniciar con cinco mascotas confirmadas; rechazar el POST con ese 409 y después permitir una recarga GET. | Mismos cinco UUID tras el rechazo y tras la recarga; no entidad temporal ni éxito ficticio. |
| A03 | Editar mascota con fecha de nacimiento, fechaAproximada, raza, peso, notas e imagen existentes; cambiar solo nombre y guardar. | PUT al UUID correcto, otros campos iguales, ausencia de fotoPerfil y cambioImagen; UI usa la respuesta del 200. |
| A04 | Repetir edición con edad aproximada, edadValor y edadUnidad en lugar de fecha de nacimiento. | Conserva edadValor/edadUnidad/fechaAproximada, fechaNacimiento null y los demás datos; imagen omitida. |
| A05 | GET devuelve mascotas propias y compartidas con propietarioId distinto y nombres iguales. | Todas se muestran por sus UUID; no deduplicar por nombre ni atribuir compartidas al propietario. Las pruebas previas de permisos siguen vigentes. |
| A06 | Abrir directamente el detalle de una mascota eliminada, sin datos precargados; GET responde 404. | Estado de error/no disponible, sin ficha inventada ni acciones de edición/eliminación; sin reintentos automáticos continuos. |
| A07 | Con estado confirmado, una actualización en curso termina en 403 / ACCESO_DENEGADO. | Promesa rechazada, datos confirmados intactos y sin éxito. Prueba del manejo del rechazo, no prueba de autorización real del backend. |
| A08 | Con estado confirmado, una eliminación en curso termina en 403 / ACCESO_DENEGADO. | Mascota permanece en la colección y el error se propaga; no navegación de éxito. Reutilizar la cobertura visual ya existente del diálogo rechazado. |

Se amplían pruebas previas en lugar de duplicarlas cuando ya cubren parte de una fila. El objetivo son ocho escenarios identificables, no forzar ocho archivos ni una cantidad artificial de tests. No son pruebas de solicitudes lentas ni se agregan esperas arbitrarias.

## Recorridos QA con backend real

| ID | Pasos y precondiciones | HTTP y resultado esperado |
|---|---|---|
| Q01 | Propietario con cupo: desde la UI crear con nombre/especie, sin edad ni imagen; guardar UUID real; abrir listado y detalle, editar nombre, recargar; eliminar y volver a consultar listado y URL de detalle. | POST 201; GET listado/detalle 200; PUT 200; DELETE 204 sin JSON; tras borrar, ausente en GET listado y detalle 404. Alta contiene fechaAproximada false y no envía fotoPerfil si no se cambió imagen. La UI refleja cada resultado. |
| Q02 | Mascota QA con raza, nacimiento, marca aproximada, peso y notas; renombrar solamente. | PUT 200 y GET 200 conservan los demás valores. Verificar también una mascota con imagen existente sin cambiarla; imagen preservada sin enviar intención. |
| Q03 | Mascota QA con edad aproximada y unidad; editar otro dato y recargar. | PUT 200 y GET 200 conservan edadValor, edadUnidad y fechaAproximada, sin convertirlos accidentalmente en fecha o null. |
| Q04 | Cuenta Free con cinco propias activas: intentar sexta desde UI. | POST 409 / LIMITE_MASCOTAS_ALCANZADO; mensaje visible y borrador conservado; nueva consulta conserva exactamente las cinco anteriores. |
| Q05 | Cuenta Free con cuatro propias y al menos dos compartidas: crear quinta propia y luego intentar sexta. | Quinta propia 201 aunque listado tenga más de cinco; sexta propia 409. Compartidas no consumen cupo. |
| Q06 | Cuenta Free al límite: eliminar una propia QA y crear su reemplazo. | DELETE 204; nuevo POST 201; máximo cinco propias activas. No reutilizar para borrar datos preexistentes. |
| Q07 | Cuenta Premium con cinco propias activas: crear sexta y recargar. | POST 201; GET confirma UUID nuevo y seis propias activas. |
| Q08 | Sesión Familia con vínculo vigente y mascota del propietario QA. Consultar desde UI; verificar ausencia de acciones; enviar PUT y DELETE prohibidos por cliente de pruebas autenticado y releer con propietario. | GET incluye compartida con propietarioId original y detalle 200; UI sin editar/eliminar; PUT/DELETE 403 / ACCESO_DENEGADO; GET del propietario conserva los campos y la mascota sigue activa. |
| Q09 | Repetir Q08 con Cuidador. | Mismos rechazos del perfil y conservación posterior; el rol de salud no cambia la propiedad del perfil. |

Los PUT/DELETE prohibidos de Q08-Q09 son verificación explícita de autorización con UUID válidos de recursos QA, no inyección de datos inválidos en capas de presentación. Registrar respuesta saneada sin Authorization.

## Evidencia y criterios de cierre
Cada recorrido registra: ID del caso, fecha/hora, commit y cambios locales de la web probada, versión del backend, rol/plan, pasos, UUID, método/ruta, HTTP/código esperado y obtenido, captura o cuerpo saneado, resultado y defecto asociado si corresponde. No usar evidencia histórica como si correspondiera a esta ejecución.

Cerrar QA-MAS-01 solo cuando Q01-Q09 y regresiones aplicables aprueben. Si no se ejecutó un caso por falta de cuentas o entorno, declararlo pendiente, sin marcar éxito. Los informes automatizados y manuales deben diferenciarse.

## Implementación autorizada
Suite `frontend-web/tests/mascotas/gestion-formulario-http.test.tsx`: pantallas, formulario, hook de mascotas y cliente API reales. Se simulan HTTP, identidad y vínculos de la cuenta, navegación de Next y el módulo clínico ajeno al alcance. No se usa Selenium ni navegador real.

### Trazabilidad de los escenarios
- G01: alta mínima, UUID confirmado, detalle, DELETE 204, listado tras recarga y detalle 404 con nuevo montaje.
- A01/A02: 409 de cupo, borrador conservado, reintento, mismos cinco UUID después del error y montaje nuevo.
- A03/A04: renombrar sin perder nacimiento o edad aproximada, raza, peso, notas o imagen; PUT exacto y comprobación tras montaje nuevo.
- A05: propias y compartidas homónimas conservan sus UUID.
- A06: detalle 404 sin ficha ni acciones ficticias ni renovación de sesión.
- A07/A08: PUT/DELETE 403 mantienen los datos confirmados y muestran error, sin éxito ni refresh.
- G02 (Familia/Cuidador): lectura compartida desde listado y sin acciones o solicitudes de edición/eliminación.
- G04: borrar una propia y dar de alta su reemplazo desde la UI, con listado confirmado tras nuevo montaje.
- G03 (Free/Premium): más de cinco mascotas visibles no impide enviar alta; se acepta el 201 del servidor controlado. No prueba el cálculo del cupo en backend.

Los casos reales Q04-Q09 que dependen del conteo, vigencia Premium o autorización del servidor permanecen pendientes de integración con backend real. No se presentan como aprobados mediante estas simulaciones.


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


## Verificación posterior autorizada en entorno aislado
El usuario autorizó comprobar las reglas reales en un entorno aislado después de la etapa automatizada. Se ejecutaron Q01-Q09 por HTTP real: 9/9 aprobados, 72 solicitudes con HTTP esperado igual al obtenido, sobre backend f0503a4 y PostgreSQL independientes. Se retiraron todos los recursos temporales y se conservaron los contenedores habituales. Esta ejecución resuelve los pendientes de backend de los apartados anteriores; la interfaz continúa verificada por Vitest/Testing Library, sin una corrida de navegador real.

Detalle y límites: [qa-mas-01-aislado-2026-12-08.md](testing/qa-mas-01-aislado-2026-12-08.md). Evidencia saneada en `docs/testing/evidencias/qa-mas-01-2026-12-08.json`. No se realizaron commit ni push.
