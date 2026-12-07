# Pruebas de integración web de avatares y fotos

## Objetivo

Verificar que el frontend representa, modifica y conserva la imagen de una mascota de acuerdo con el contrato publicado en backend `f0503a4e41bf105a884c4205d014cad6e6132c2f`. La cobertura automatizada ya se implementó y ejecutó. Los resultados, fallos anteriores y recorridos de QA están en [resultados web](resultados_avatares_web_2026-12-06.md); la variante fechada de QA04 sigue pendiente del último acceso manual.

El backend ya cuenta con 135 pruebas aprobadas de JSON, HTTP, PostgreSQL, permisos, migraciones y concurrencia. La cobertura web agrega controles de tipos y catálogo, interacción del formulario, transporte del pedido y estado compartido. No reemplaza ni vuelve a presentar aquellas 135 como pruebas del navegador.

## Alcance y restricciones

- Usar TypeScript, ESLint, Vitest, Testing Library y la infraestructura existentes. No agregar una nueva librería de esquemas de respuestas ni otra dependencia de pruebas por esta tarea.
- Mantener la compatibilidad heredada en las pruebas API. El formulario nuevo debe enviar cambioImagen, nunca fotoPerfil.
- No eliminar fallos anteriores ni agregar skips para que la pipeline apruebe. Mantener la postergación acordada de usePets y las ocho pruebas de respuestas incompatibles.
- Native, subida de archivos y cambios de reglas de negocio quedan fuera de estas pruebas web.
- Los casos con fetch simulado verifican transporte y reacción del cliente; no demuestran persistencia real. Esa persistencia se valida en QA contra el backend actualizado.

## 1 Comprobaciones estáticas

| ID | Comprobación | Evidencia y archivo |
| --- | --- | --- |
| EST01 | Pet conserva todos los campos del DTO de respuesta e incluye avatarId como string o null, presente en la respuesta. | Ampliar la política de null de `tests/mascotas/contrato.test.ts`. La comparación falla si cambia el nombre, tipo, presencia o nulabilidad. |
| EST02 | CambioImagen solo permite avatar con ID, foto con URL y quitar sin datos adicionales. | Archivo TypeScript incluido en typecheck con ejemplos válidos y `@ts-expect-error` para tipo desconocido, ID/URL ausente, null y campos contradictorios. Si un caso deja de ser rechazado, el propio compilador informa la expectativa incumplida. |
| EST03 | PetRequest permite omitir la intención y prohíbe combinar formato nuevo y heredado o escribir avatarId en la raíz. | Ejemplos de compilación con `exactOptionalPropertyTypes`; no usar casts para forzar que los casos pasen. |
| EST04 | La comparación con Java reconoce el objeto cambioImagen sin tratarlo como un escalar o ignorarlo. | Extender `tests/compartido/contratos.ts` de manera explícita y agregar casos del lector: objeto conocido, campo requerido quitado, tipo cambiado y estructura no soportada. No afirmar que leer un record deduce las reglas del switch del constructor: la semántica de las variantes se apoya además en los tests reales del DTO backend. |
| EST05 | Los catálogos backend/web tienen los mismos IDs y etiquetas, sin vacíos ni duplicados, y cada ID tiene un recurso local permitido. | Nuevo `tests/mascotas/catalogo.test.ts`; verificar archivos existentes bajo public/avatares y que ningún ID se use directamente como ruta. No fijar para siempre la cantidad ocho: comparar contra el catálogo publicado para permitir ampliaciones revisadas. |
| EST06 | Todos los controles comparan con el backend que conoce avatares. | Actualizar BACKEND_REF a f0503a4 y ampliar sparse-checkout para incluir `backend/src/main/resources/catalogos`. Una modificación de catálogo o DTO debe hacer fallar el control correspondiente si web no se adapta. |

El lector estático debe seguir fallando de forma explícita ante tipos o políticas JSON desconocidas. Sus pruebas no deben usar como oráculo el mismo resultado calculado por el lector. Las nuevas políticas se revisan junto con los fixtures del backend, sin bajar la exigencia de los demás módulos.

## 2 Formulario y selector

Implementar en `tests/mascotas/formulario.test.tsx` y, para interacción aislada del selector, un archivo específico si evita repetir preparación. Las peticiones se verifican por contenido completo, no solo por presencia de un campo.

| ID | Preparación y acción | Resultado esperado |
| --- | --- | --- |
| FOR01 | Free crea eligiendo cada avatar del catálogo. | Un guardado con cambioImagen avatar e ID elegido; sin fotoPerfil ni avatarId en raíz. |
| FOR02 | Mascota con foto: elegir avatar y guardar. | Se envía únicamente la intención avatar; el formulario no intenta sincronizar columnas mediante dos campos separados. |
| FOR03 | Premium con avatar o sin imagen: ingresar foto y guardar. | Intención foto con URL normalizada, sin avatarId ni fotoPerfil en raíz. |
| FOR04 | Free o perfil todavía no disponible: intentar agregar/cambiar foto. | Campo bloqueado; incluso al alterar el DOM no se guarda una foto nueva. |
| FOR05 | Quitar foto o avatar. | Intención quitar; no enviar null en el campo heredado. |
| FOR06 | Editar nombre sin cambiar imagen, con foto, avatar o estado genérico. | La petición omite cambioImagen y fotoPerfil. No confundir ausencia con quitar. |
| FOR07 | Cambiar la selección y volver a la original, incluida foto conservada en Free. | No se envía intención. La foto anterior no exige Premium por conservarla. |
| FOR08 | Seleccionar otra imagen y cancelar. | No se llama onSave ni se modifica el objeto original o el contexto. |
| FOR09 | Backend responde 403/PREMIUM_REQUERIDO al guardar foto. | Mensaje visible, diálogo abierto y selección conservada; puede elegir avatar y reintentar. No anuncia éxito ni hace refresh por ese 403. |
| FOR10 | Backend responde 500 o falla la red. | Conserva campos y selección, libera el estado de carga y permite reintentar. |
| FOR11 | Doble clic y guardado pendiente. | Un solo envío. Selector, cancelar y guardar bloqueados; no se cambia la selección mientras responde. |
| FOR12 | Cuidador/Familia con Premium propio abre el formulario de otra mascota. | No se habilita el selector; alterar el DOM no permite guardar una nueva imagen. |
| FOR13 | Navegar el selector con teclado. | Las opciones tienen nombres accesibles, foco y selección perceptible. Verificar semántica de radio, no simular coordenadas. |
| FOR14 | URL HTTP/HTTPS válida, FTP, puerto fuera de rango o longitud excedida. | El frontend permite solo los pedidos válidos. Cubrir la frontera de 255/256 y 65535/65536 mediante interacción o submit controlado, sin depender únicamente del maxlength. |

Adaptación necesaria: los tests existentes que esperan fotoPerfil null al quitar deben esperar cambioImagen quitar. Los que prueban alta/cambio de foto deben esperar la variante foto. Se mantienen los tests API heredados que ejercitan fotoPerfil: null, porque el servidor sigue admitiendo ese formato.

## 3 Representación y respaldo

Ampliar `tests/mascotas/presentacion.test.tsx` sin modificar los casos de edad que son independientes de esta integración.

| ID | Caso | Resultado esperado |
| --- | --- | --- |
| VIS01 | Avatar conocido. | Recurso correcto del catálogo y nombre accesible de la mascota. |
| VIS02 | Foto personalizada. | Usa la URL confirmada por el servidor. |
| VIS03 | Ambos campos null. | Respaldo genérico por especie, sin imagen rota. |
| VIS04 | ID no reconocido por esta versión del cliente. | Respaldo sin lanzar error, construir una ruta arbitraria ni cambiar datos. |
| VIS05 | Evento error de imagen para foto o recurso de avatar. | Respaldo visible y sin reintentos infinitos de la misma URL. |
| VIS06 | Cambia la URL o el ID después de un error previo. | Puede mostrar la imagen nueva; el estado de fallo anterior no se arrastra. |

## 4 Transporte y estado compartido

| ID | Comprobación | Lugar y resultado esperado |
| --- | --- | --- |
| API01 | POST/PUT de las tres intenciones. | `tests/mascotas/api.test.ts`: método, ruta, Bearer y cuerpo JSON exactos; sin metadatos internos. |
| API02 | Omisión de intención y conservación del formato heredado. | Mantener pruebas diferenciadas de ausencia, cambioImagen quitar y fotoPerfil null heredado. No cambiar todos los casos al formato nuevo y perder cobertura de compatibilidad. |
| API03 | Respuesta con avatarId y fotoPerfil mutuamente excluyentes. | El módulo entrega los datos del servidor sin inventar una imagen alternativa. No agregar validación general de respuestas fuera del alcance acordado. |
| API04 | Rechazos 400, 403 y 500; desconexión. | Conserva codigo y mensaje; un 403 no provoca POST /auth/refresh ni reintento automático de la operación. |
| ESTADO01 | Actualizar imagen de una mascota entre dos con el mismo nombre. | `tests/mascotas/estado.test.tsx`: se actualiza el ID correcto con la respuesta del backend. |
| ESTADO02 | Actualización rechazada o pendiente. | El contexto conserva la imagen confirmada anterior; la selección temporal solo pertenece al formulario. |
| ESTADO03 | Alta con avatar y recarga posterior. | La respuesta de alta y un GET simulado posterior se reflejan en usePets sin otra persistencia local de imagen. |
| ESTADO04 | Integración formulario, API y contexto. | Prueba con fetch simulado: elegir, guardar, recibir respuesta y volver a mostrar el dato confirmado. Una respuesta de error no cierra el formulario ni muestra éxito. |

## 5 QA con backend real

Estos casos requieren la web de la rama de correcciones y QA backend en f0503a4 con Flyway 16; no se resuelven con mocks.

| ID | Recorrido | Evidencia |
| --- | --- | --- |
| QA01 | Free elige avatar y navega Inicio, listado, detalle y eventos clínicos. | Misma imagen y GET con avatarId elegido y fotoPerfil null. |
| QA02 | Recargar y abrir otra sesión de la misma cuenta. | La elección persiste sin depender de sessionStorage/localStorage. |
| QA03 | Premium cambia avatar a foto; luego cambia a avatar y quita la imagen. | Inspeccionar cada JSON enviado y ambos campos de la respuesta. |
| QA04 | Cobertura vencida: conservar foto, elegir avatar y recibir rechazo al intentar foto nueva. | Conservación de datos y mensaje correcto; ningún refresh por 403. |
| QA05 | Teclado y pantalla angosta. | Selección, foco, nombres y vista previa utilizables; los diseños se distinguen más allá del color. |

No usar una cuenta real para forzar vencimiento o cambios de permisos. La preparación de cobertura especial se realiza con cuentas QA, sin editar tokens ni falsear resultados del servidor.

## Orden de implementación y cierre

1. Actualizar referencia backend y lector de contratos; comprobar EST01 a EST06 antes de ampliar expectativas funcionales.
2. Adaptar los tests existentes del formulario, conservando regresiones de peso y la compatibilidad API heredada.
3. Agregar catálogo, selector, presentación, API y estado compartido. Ejecutar primero esos archivos y luego la suite web completa.
4. Ejecutar typecheck, lint, autenticación y build; conservar los fallos previos y reportar por separado cualquier regresión nueva.
5. Realizar QA01 a QA05 y guardar resultados con commits de backend/web, sin contabilizar casos pendientes como aprobados.

Comandos desde frontend-web:

```powershell
$env:FRONTEND_BACKEND_DIR = "D:\AAAIES\PP 2\backend"
npm run check:web
npx vitest run --config vitest.web.config.ts tests/mascotas
npm run test:web:reporte
npm run test:auth
npm run build:windows
```

Cierre: los casos de esta integración aprueban, la CI usa el SHA correcto y el catálogo completo, no hay regresiones nuevas y queda evidencia del QA real. La pipeline completa no se declara verde si conserva fallos conocidos de otros comportamientos.
