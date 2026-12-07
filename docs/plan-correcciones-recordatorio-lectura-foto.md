# Plan técnico: conservar mascota del borrador y descartar lecturas obsoletas de fotos

## 1. Objetivo

Resolver los dos errores reproducidos en la revisión de d0dfa4d: cambio involuntario de mascota al perder permisos con un alta de recordatorio abierta, y respuesta tardía del detalle de una foto que reemplaza otra selección o reabre el visor cerrado.

Alcance: frontend-web. Primero se registra este plan y después se implementa y verifica. Las tareas empiezan pendientes; el estado final se documentará con evidencia.

## 2. Decisiones y límites

### Recordatorio

- El ID de mascota seleccionada vive en un useState del formulario, inicializado desde el recordatorio editado o la primera mascota apta para el alta. No se reinicia al recibir otra colección.
- El select es controlado. Si pierde su opción, se conserva el ID original y se agrega una opción deshabilitada con un mensaje claro. No se selecciona otra mascota automáticamente.
- Guardar exige que el ID seleccionado siga en la colección autorizada, que puedeGuardar sea true y que no haya un envío en curso. El submit vuelve a comprobar esas condiciones y usa el ID del estado, conservando las validaciones actuales de campos y la guarda del padre.
- RemindersView pasa aptas al formulario. El borrador se conserva durante una revalidación cuando el diálogo permanece abierto; si vuelve el permiso, se recupera la misma asociación. Elegir otra mascota requiere una acción explícita de la persona.
- Se conserva la regla existente de cerrar el alta cuando no queda ninguna mascota preparable. En edición no se habilita cambiar la asociación.

### Lectura del detalle de foto

- Encapsular el ciclo de lectura del visor en features/photos/use-detalle-foto.ts. No introducir una librería ni un gestor global de consultas.
- Cada apertura crea un AbortController propio. Abrir otra foto, cerrar, cambiar de álbum, perder acceso o desmontar cancela e invalida únicamente esa lectura.
- Además del aborto, comprobar identidad de la consulta y del recurso antes de aplicar éxito, error o finalización. Una respuesta obsoleta no cambia foto, mensaje ni indicador de carga aunque el transporte simulado o la respuesta ya resuelta no respete el aborto.
- El estado visible se identifica por álbum para no mostrar la foto de otro recurso al cambiar de ruta. El cliente HTTP transporta el signal; el hook decide cuándo una lectura deja de ser vigente.
- getPhoto admite un AbortSignal opcional y lo transmite a apiRequest. Se conserva el error original de cancelación en lecturas GET/HEAD; no se transforma en error de conexión ni se interpreta como sesión vencida.
- No iniciar un GET ya cancelado, ni renovar/reintentar por un 401 recibido después de cancelar la lectura. Una renovación compartida que ya esté en curso no se aborta ni se modifica: se deja de continuar esa lectura cuando termina.
- Se mantiene el tratamiento de errores vigentes: red/500 se informan y 403/404 retiran el detalle. Las cancelaciones intencionales no muestran alertas.

### Fuera de alcance

No se agrega cancelación, reintento ni nueva semántica a guardar o eliminar fotos, álbumes, mascotas o recordatorios. createPhoto, deletePhoto, updateAlbum, removeAlbum, addPhoto y removePhoto conservan su comportamiento. Cerrar el visor después de una eliminación exitosa puede cerrar su lectura, pero nunca cancela la eliminación. Tampoco se refactoriza el listado general de álbumes/fotos, se integra el endpoint de ocurrencias, se resuelven los otros seis fallos conocidos, ni se cambian backend, datos QA o frontend-native.

## 3. Fundamento técnico

React documenta la limpieza al cambiar dependencias/desmontar y el descarte de resultados anteriores para evitar carreras de consultas. AbortController permite abortar fetch y el consumo de su respuesta; el aborto del cliente no equivale a revertir una operación en el servidor. Por eso se limita este cambio a lectura y se combina cancelación con control de vigencia.

Referencias oficiales consultadas:

- [React: useEffect, limpieza y consultas](https://react.dev/reference/react/useEffect#fetching-data-with-effects).
- [MDN: AbortController.abort](https://developer.mozilla.org/en-US/docs/Web/API/AbortController/abort).
- [MDN: AbortSignal.throwIfAborted](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/throwIfAborted).

## 4. Tareas medibles y testeables

| ID | Tarea y entregable | Dependencias | Criterio de éxito y evidencia |
|---|---|---|---|
| T01 | Registrar alcance, decisiones, línea base y pruebas de regresión existentes antes de editar producción. | Ninguna | Plan creado; estado Git inicial limpio; línea base disponible: 550 casos, 535 aprobados, seis fallidos anteriores y nueve omitidos. |
| T02 | Incorporar a suites versionadas las dos reproducciones de la revisión. | T01 | Dos pruebas fallan sobre el código previo: pedido con mascota diferente y foto A reemplazando B. Conservar IDs explícitos y orden controlado de respuestas. |
| T03 | Controlar selección del formulario y agregar la opción no disponible, aviso y guarda de submit. | T02 | Pruebas: retirar seleccionada no la sustituye; botón bloqueado; envío directo no llama onSave; texto del borrador conservado; lista vacía o reordenada no reasigna. |
| T04 | Conectar la lista aptas con el formulario y conservar la comprobación del padre. | T03 | Integración Familia → Cuidador mantiene el ID o cierra el diálogo si no hay opciones; jamás crea para otra mascota. Elegir otra explícitamente permite enviar; recuperar permiso conserva la original. |
| T05 | Transportar AbortSignal opcional por getPhoto y el cliente, limitando el manejo nuevo de cancelación a lecturas. | T02 | Pruebas HTTP: mismo signal llega a fetch; cancelación previa no envía; aborto pendiente no se transforma en network; una lectura cancelada no refresca ante 401; errores reales siguen funcionando. |
| T06 | Implementar hook de detalle con controlador por lectura, identidad de operación y clave de álbum. | T05 | Dos aperturas abortan A; resolver/rechazar A tarde no modifica B ni su carga; dos lecturas independientes no se cancelan entre sí. |
| T07 | Integrar el visor y su cierre con el hook, manteniendo escrituras existentes. | T06 | Cerrar antes de respuesta no reabre visor; cambiar álbum, revocar acceso y desmontar invalidan lectura. Lectura normal y errores vigentes conservan comportamiento. |
| T08 | Completar pruebas de ciclo de vida y errores con transportes que respetan y que ignoran signal. | T04, T07 | Cubrir éxito/error/finally obsoletos, abortos sin alertas, identidad del álbum, StrictMode y un aborto que no cancela otra consulta. Sin skip nuevos ni esperas arbitrarias. |
| T09 | Ejecutar las suites afectadas y las 86 pruebas de permisos existentes. | T08 | Todos los casos de recordatorios/fotos/permisos afectados pasan; las dos reproducciones pasan con las correcciones. |
| T10 | Ejecutar tipos, lint, autenticación y build; generar informe web completo con backend canónico. | T09 | check:web, 27 pruebas Node y build aprobados; suite completa sin fallos nuevos ni omisiones nuevas. Si persisten los seis anteriores, informarlos sin declararla verde. |
| T11 | Revisar diff y documentar resultados y trazabilidad por tarea. | T10 | Evidencia verificable con conteos reales; ninguna modificación a las funciones de guardado/eliminación ni a datos QA. |
| T12 | Guardar el alcance terminado en un commit local y verificar el estado. | T11 | Commit con estos cambios y documentación, sin push; Git limpio, manteniendo las omisiones y fallos anteriores visibles. |

## 5. Pruebas mínimas de aceptación

- R01: seleccionar Luna, completar título y perder acceso; Luna continúa identificada como no disponible y Guardar queda deshabilitado.
- R02: el submit disparado directamente no cambia el ID ni envía una mascota no autorizada.
- R03: la vuelta del permiso restaura la misma selección y el mismo título; elegir Milo manualmente permite cambiar la asociación del alta.
- R04: cambiar el orden, recibir una lista vacía y editar un recordatorio existente no reasignan su mascota.
- F01: abrir A, cerrar y resolver A no vuelve a abrir el visor.
- F02: abrir A y luego B, resolver B primero y A después conserva B.
- F03: error o finally de A no borra B ni termina su carga.
- F04: cambio de álbum, revocación y desmontaje abortan y descartan la lectura pendiente.
- F05: errores vigentes de red/500 se muestran; 403/404 retiran detalle; cancelar no muestra error ni cierra la sesión.
- F06: dos consumidores tienen controladores independientes; StrictMode no deja una consulta válida bloqueada.
- H01: signal idéntico en fetch; aborto antes/durante lectura y durante el cuerpo; sin refresh ni reintento si ya se canceló.
- H02: solicitudes normales y contratos de POST/DELETE actuales no se modifican; suites previas de API/escrituras siguen pasando.

## 6. Validación y registro

Desde frontend-web en PowerShell:

```powershell
$env:FRONTEND_BACKEND_DIR = 'D:\AAAIES\PP 2\backend'
npm run check:web
npx vitest run --config vitest.web.config.ts tests/recordatorios tests/fotos tests/permisos
npm run test:web:reporte
npm run test:auth
npm run build:windows
```

Las pruebas usan componentes, hook y cliente reales con respuestas controladas; no consumen ni alteran las cuentas QA del usuario. Las reproducciones demuestran condiciones de carrera con promesas diferidas, sin sleeps. Se conserva la evidencia previa en .vitest y se agregará un informe de ejecución con resultados reales al completar el plan.

## 7. Ejecución y evidencia — 2026-12-07

Plan ejecutado. Las dos regresiones fallaron antes de editar producción y pasan con la solución. Se incorporaron 31 casos nuevos aprobados, incluidos automáticamente en CI. Suites afectadas: 176 aprobados; suite completa: 566 aprobados, seis fallos anteriores y nueve omisiones anteriores. Tipos, lint, 27 casos de autenticación y build aprobados. Las seis funciones de escritura de fotos/álbumes comparadas con la base no cambiaron.

El cierre se guarda en un commit local de esta tarea, sin push. [Trazabilidad T01–T12 e informe](testing/correcciones_lectura_seleccion_2026-12-07.md). [Evidencia JSON](testing/evidencias/correcciones-lectura-seleccion-2026-12-07/resultado.json).
