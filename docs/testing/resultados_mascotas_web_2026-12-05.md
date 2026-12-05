# Resultados de Mascotas web — 05/12/2026

> Actualización posterior: se aplicó la [recarga única del listado](recarga_unica_mascotas.md). El reporte visual actual tiene 124 casos: 105 aprobados y 19 fallidos. MAS-WEB-03 queda parcialmente resuelto: recargas corregidas; alta pendiente tras deshabilitar aún abierta. Los resultados que siguen conservan la ejecución inicial de 120 casos.

## Resultado

TypeScript y ESLint aprobados. Suite de Mascotas: **120 casos, 100 aprobados,
20 fallidos y ninguno omitido**. Las 27 pruebas previas de autenticación también
aprobaron. Los fallos permanecen activos: no hay skip, todo ni expectativas de
fallo. No se modificó la implementación de Mascotas para conseguir aprobaciones.

| Archivo | Casos | Aprobados | Fallidos |
| --- | ---: | ---: | ---: |
| contrato.test.ts | 28 | 27 | 1 |
| api.test.ts | 23 | 15 | 8 |
| formulario.test.tsx | 31 | 28 | 3 |
| presentacion.test.tsx | 16 | 14 | 2 |
| estado.test.tsx | 9 | 7 | 2 |
| pantallas.test.tsx | 13 | 9 | 4 |
| Total | 120 | 100 | 20 |

Plan y referencias: [plan de pruebas](plan_pruebas_mascotas_web.md).
Evidencia con todos los escenarios: [resultados](evidencias/mascotas-web-2026-12-05/resultados.json).
Informe completo de Vitest: [vitest.json](evidencias/mascotas-web-2026-12-05/vitest.json).

## Hallazgos

Los fallos de distintos ejemplos no representan veinte defectos independientes.
Se agrupan en los diez hallazgos siguientes. “Observado” se refiere a la ejecución
local controlada, con HTTP y límites de otros módulos simulados, no a producción.

### MAS-WEB-01 — Falta validar la respuesta antes de tratarla como mascota

**8 casos; brecha del estándar de frontera de datos acordado.** El cliente resuelve
como Pet nombres numéricos/nulos, peso en texto, fecha inexistente, objeto incompleto
y null; listPets también acepta un objeto o elementos null. Se esperaba un error
controlado antes de entregar datos incompatibles al consumidor.

Esto no demuestra que el backend actual esté emitiendo respuestas incorrectas.
Demuestra que el frontend confía en la anotación Promise<Pet> sin validar en ejecución.
Ubicación: features/pets/api.ts y su uso de apiRequest. Pruebas: api.test.ts.

### MAS-WEB-02 — PetRequest es más restrictivo que el request JSON permitido

**1 caso; diferencia del contrato de transporte.** PetRequest exige todas las
propiedades. El backend permite omitir raza, fechaNacimiento, fechaAproximada,
edadValor, edadUnidad, fotoPerfil, pesoActual y notas. El tipo no expresa esas
omisiones, especialmente la diferencia entre foto ausente y foto null.

Los nombres, tipos escalares y nulabilidad declarados sí coinciden con la política
revisada. Esta diferencia no implica que el formulario de datos completos siempre
falle: conviene separar un DTO de transporte fiel del modelo del formulario.
Ubicación: features/pets/types.ts. Prueba: contrato.test.ts.

### MAS-WEB-03 — El hook permite sobrescrituras por operaciones antiguas

**2 casos; defectos reproducibles de estado.** Una recarga antigua, resuelta después
de una nueva, sustituye “Actual” por “Antigua”. Un alta que termina después de
deshabilitar el módulo repuebla la lista que se había limpiado.

Se esperaba que prevalezca la generación vigente y que una operación de una sesión
anterior no restablezca sus datos. Ubicación: features/pets/use-pets.ts.
Pruebas: estado.test.tsx. Esto no prueba una concesión de acceso en el backend.

### MAS-WEB-04 — Un detalle anterior puede sustituir la mascota de la ruta actual

**1 caso; defecto reproducible de identidad.** Se solicita A y después B. Al
responder B aparece Nala; al responder A tarde, la pantalla vuelve a mostrar Luna.
Se esperaba conservar B, incluido el ID enviado al historial clínico.
Ubicación: components/screens/pet-detail-view.tsx. Prueba: pantallas.test.tsx.

### MAS-WEB-05 — La mascota compartida ofrece acciones de propietario

**1 caso; incumplimiento de CU13/CU14 en la interfaz.** Para propietarioId diferente
del usuario se muestran dos botones “Editar mascota” y el botón de eliminación.
Se esperaba no ofrecer esas acciones. La prueba no afirma que el backend permita
ejecutarlas: allí deben seguir rechazándose independientemente de la interfaz.
Ubicación: components/screens/pet-detail-view.tsx. Prueba: pantallas.test.tsx.

### MAS-WEB-06 — No se bloquea visualmente el cambio de foto para Free

**1 caso; incumplimiento de RN004/CU03.** El campo de foto está habilitado para
Free. El CU pide mostrarlo bloqueado e indicar Premium. Retirar una foto previa
sigue permitido por la política vigente; ese escenario sí aprobó y debe conservarse.
Ubicación: features/pets/pet-form-dialog.tsx. Prueba: formulario.test.tsx.

### MAS-WEB-07 — El perfil permite editar directamente el peso

**1 caso; desviación de CU13 a confirmar con la política vigente.** El campo peso
se puede editar en el formulario del perfil. CU13 indica registrarlo como evento
clínico. El backend vigente protege el peso derivado cuando hay un evento PESO,
pero contempla un peso de ficha cuando no lo hay. La prueba conserva el criterio
de CU13: antes de corregir producto debe confirmarse si esa excepción es intencional.
Ubicación: features/pets/pet-form-dialog.tsx. Prueba: formulario.test.tsx.

### MAS-WEB-08 — Editar otro campo reenvía una foto no modificada

**1 caso; diferencia con la instrucción del contrato vigente.** Cambiar solo el
nombre vuelve a mandar fotoPerfil. docs/fotos_premium.md indica omitir el campo si
no se desea modificarlo. El backend acepta reenviar la misma URL, por lo que este
caso no demuestra una pérdida inmediata de foto. La omisión evita imponer un valor
viejo si la foto se modificó por otra operación. Prueba: formulario.test.tsx.

### MAS-WEB-09 — Faltan advertencias y acceso a exportación al eliminar

**2 casos; incumplimiento de CU14 pasos 4 y 5.** El diálogo solo indica que la mascota
saldrá del listado. No advierte la pérdida de acceso de cuidadores ni ofrece la
exportación previa. Confirmar, cancelar y recuperarse de un DELETE rechazado sí
aprobaron. Ubicación: components/screens/pet-detail-view.tsx. Pruebas: pantallas.test.tsx.

### MAS-WEB-10 — La presentación transforma fechas inválidas en edades aparentes

**2 casos; falta defensiva ante datos fuera de contrato.** Con reloj 05/12/2026,
2026-02-30 se presenta como “Menos de 1 año” y 2026-12-06 como “-1 años”.
Se esperaba ausencia de edad calculada para una fecha inexistente o futura.
No se afirma que el backend actual entregue esas fechas. Ubicación:
features/pets/pet-presentation.tsx. Pruebas: presentacion.test.tsx.

## Prioridad de atención

Orden propuesto el 05/12/2026. La prioridad combina impacto potencial y evidencia;
no convierte un caso de componente en un incidente comprobado de producción.
P1: investigar y corregir primero si el flujo real lo confirma. P2: corregir en
la siguiente tanda funcional. P3: mejora posterior o ajuste de contrato.

| Orden | Prioridad | Hallazgo | Motivo y siguiente acción |
| --- | --- | --- | --- |
| 1 | P1 | MAS-WEB-03: operaciones antiguas modifican el estado | Una operación pendiente puede repoblar el módulo después de deshabilitarlo; también se pierde el resultado más reciente de una recarga. Reproducido en el hook. Confirmar el ciclo real de cierre/cambio de sesión y proteger la vigencia de operaciones. |
| 2 | P1 | MAS-WEB-04: se muestra otra mascota por respuesta tardía | Riesgo de mostrar A mientras la ruta y las acciones corresponden a B. Reproducido al reutilizar el componente; verificar primero si el router lo conserva o desmonta. |
| 3 | P2 | MAS-WEB-08: se reenvía una foto no modificada | Puede imponer un valor antiguo frente a otro cambio o provocar un rechazo Premium al editar otros datos. Omitir cuando no cambió; null solo para retiro explícito. El riesgo concurrente no fue probado contra el backend real. |
| 4 | P2 | MAS-WEB-05: acciones de propietario en mascota compartida | La interfaz ofrece acciones que no corresponden. Corregir visibilidad; esto no demuestra un fallo de autorización en el servidor. |
| 5 | P2 | MAS-WEB-09: confirmación de eliminación incompleta | Una acción destructiva carece de las advertencias y exportación que pide CU14. Confirmar/cancelar y DELETE rechazado ya funcionan en las pruebas. |
| 6 | P2 | MAS-WEB-06: foto habilitada para Free | Evitar ofrecer una modificación que el backend debe rechazar. Conservar la posibilidad de retirar foto incluso sin Premium. |
| 7 | P3; junto con 08 | MAS-WEB-02: PetRequest demasiado restrictivo | Ajustar DTO/formulario para representar las omisiones necesarias. No es un fallo de ejecución demostrado por sí solo. |
| 8 | P3; decisión arquitectónica | MAS-WEB-01: respuestas externas sin validación | Protección adicional acordada, no evidencia de que el backend emita datos incorrectos. Resolver mediante esquemas de respuesta si se adopta esa protección. |
| 9 | P3 | MAS-WEB-10: fechas inválidas producen edades aparentes | Robustez frente a datos fuera de contrato, por debajo de los defectos que afectan flujos con datos válidos. No se observó al backend emitir esas fechas. |
| 10 | Decisión previa a corrección | MAS-WEB-07: edición de peso | Aclarar CU13 frente al comportamiento vigente cuando no existen eventos PESO. No cambiar producto ni expectativa para ocultar esa discrepancia. |

Los veinte casos fallidos se agrupan en diez hallazgos. Ocho casos corresponden a
la misma falta de validación de respuestas, por lo que su cantidad no aumenta por
sí sola la prioridad. Se recomienda confirmar 03/04 en un navegador con latencias
controladas antes de afirmar su incidencia en navegación o sesiones reales.

## Reproducción

Desde frontend-web, en PowerShell, comparando con la copia vigente del backend:

```powershell
$env:MASCOTAS_BACKEND_DIR = 'D:/AAAIES/PP 2/backend'
npm run check:mascotas
npm run test:mascotas
```

El segundo comando termina con código 1 por los veinte casos activos. Sin la
variable, usa ../backend junto al frontend; verificar su revisión antes de inferir
compatibilidad con el backend actual. Los hashes de los DTO están en la evidencia.
`npm run validar:mascotas` ejecuta estáticas y suite en ese orden.

## Límites y siguiente decisión

Se validaron componentes y hooks reales, no un navegador completo ni una DB.
No están cubiertos con estos mocks la autorización efectiva, persistencia, cupos
concurrentes, notificación de cuidadores, auditoría o purga. La comparación Java
lee records y una política explícita: no ejecuta Jackson ni genera OpenAPI.

No se subieron cambios ni se conectó esta suite a Actions. Antes de corregir,
conviene priorizar las carreras de datos y los permisos visibles; confirmar el
criterio de peso y separar DTO de transporte/formulario. La validación de respuestas
es la mejora defensiva prevista por el estándar, no un defecto observado del servidor.
