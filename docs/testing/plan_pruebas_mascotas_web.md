# Pruebas estáticas y de comportamiento de Mascotas web

## Objetivo

Comprobar el contrato público y el comportamiento observable del frontend con
prioridad en límites y errores. Las expectativas se declaran desde requisitos y
contratos, antes de ejecutar las pruebas. Un fallo no se convierte en expectativa
válida por coincidir con la implementación actual.

## Referencias y precedencia

- CU03_Registrar_mascota_FUSIONADO.docx: alta, datos, cupo y foto Premium.
- CU13_Editar_informacion_de_mascota.docx: precarga, cancelación, propietario y peso.
- CU14_Eliminar_mascota_FUSIONADO.docx: confirmación, advertencias y cancelación.
- docs/testing/mascotas_qa.md: edad desconocida, cuatro unidades, homónimos y nulos.
- MascotaRequestDTO/MascotaResponseDTO y Controller: JSON público y rutas HTTP.
- docs/cuidado_compartido_api.md del backend vigente: lectura compartida y permisos.
- Estándar acordado: argumentos/retornos, nulabilidad, opcionales, elementos sin usar,
  conservación de valores y rechazo de respuestas incompatibles con el contrato.

Los CU antiguos exigen fecha o edad y un selector cerrado de especie; QA vigente
permite edad desconocida y especie libre. Se usa el criterio QA más reciente para
esos dos puntos, documentando la discrepancia. No se inventa un máximo de edad por
especie sin resolver primero su divergencia con el contrato actual.

## Contrato y comparación estática

Se comparan nombres y tipos de los records Java con Pet/PetRequest mediante un
lector deliberadamente limitado a esos records. Se normalizan UUID y fechas a
string, tipos numéricos a number. Si aparece una construcción no soportada el
lector falla: no omite campos silenciosamente. JsonIgnore se excluye y los nombres
JsonProperty del creador deben coincidir con el JSON público.

La política de nulabilidad/omisión se declara explícitamente y se revisa: no se
deduce que un atributo Java de referencia siempre admita null en la respuesta.
Los campos locales se excluyen por nombre y DTO, sin ignorar campos nuevos del
backend. En Mascotas no se utilizan mascotaNombre ni reenvioDisponibleEn.

El request acepta omitir campos no obligatorios; una foto omitida conserva la
anterior y null explícito la retira. Se distingue esa capacidad del formulario,
que puede enviar una representación completa. Si PetRequest no representa todo
el request JSON permitido, se informa como diferencia del contrato, sin afirmar
por ello que todos los flujos del formulario fallen.

Por defecto se leen los DTO de ../backend, la revisión junto al frontend. Para
comparar con el backend vigente de otra copia se usa MASCOTAS_BACKEND_DIR; esa
ruta no se fija en el código. La evidencia de ejecución debe identificar ambos
commits: comparar contra una copia vieja no acredita compatibilidad con la nueva.
No es generación de OpenAPI ni prueba de serialización Jackson en ejecución.

## Matriz de expectativas

| Grupo | Casos principales y límites | Resultado esperado | Referencia |
| --- | --- | --- | --- |
| Contrato | campos, tipos, nulos, omisión, internos | coincidencia JSON, sin campos internos | DTO y estándar |
| Transporte HTTP | listado, detalle, alta, edición, eliminación | verbo/ruta/Bearer/cuerpo correctos, valores sin pérdidas | Controller |
| Respuestas | nulos válidos, decimales, Unicode, JSON inválido | conservar datos válidos y rechazar estructuras incompatibles | estándar |
| Formulario | mínimos, espacios, fecha, edades, peso y longitudes | bloquear inválidos, aceptar extremos válidos | CU03 y DTO |
| Error/cancelación | rechazo del servidor, guardado pendiente | conservar datos, permitir reintento, sin envíos duplicados | CU03/CU13 |
| Presentación | desconocidos, cero, fecha exacta, cumpleaños | no inventar edad/peso; no confundir homónimos | QA vigente |
| Listado/detalle | vacío, carga, fallo, reintento, identidad | estado correcto y datos de la mascota solicitada | CU03/CU13 |
| Propiedad/Premium | mascota ajena, foto Free | ocultar acciones de propietario y bloquear foto Free | CU13/CU14/RN004 |
| Eliminación | confirmar, cancelar, error | eliminar solo al confirmar, informar pérdida de acceso y exportación | CU14 |
| Concurrencia | respuestas antiguas y cambio de identidad | una respuesta vieja no sobreescribe el estado vigente | aislamiento de datos |

Se conserva al menos un caso válido representativo por operación. No se prueban
detalles de CSS ni estados internos de React; se utilizan campos, roles y acciones.
Los nombres de pruebas describen la expectativa y su referencia cuando corresponde.

## Herramientas y aislamiento

Vitest, React Testing Library, user-event y jsdom prueban los componentes reales.
Se sustituyen navegación de Next, autenticación y el historial clínico ajeno al
módulo. No se sustituyen el formulario ni la lógica de Mascotas. En transporte
se usa el cliente HTTP real y se simula fetch; en pruebas del hook se sustituye
la API para controlar el orden de las respuestas. Todo HTTP no simulado falla.
Fecha de referencia fija y datos ficticios. Cada caso limpia DOM y restauraciones.

El DOM simulado no demuestra compatibilidad de navegadores reales. Las pruebas de
permisos aquí verifican la interfaz y el manejo de 403; la autorización efectiva,
persistencia, cupos concurrentes, auditoría y purga de 30 días requieren pruebas del
backend/integración y no se dan por cubiertos con mocks.

## Ejecución y criterio de cierre

Desde frontend-web:

```bash
npm run check:mascotas
npm run test:mascotas
npm run validar:mascotas
```

No se exige que la suite esté verde para entregar esta auditoría. Se exige que
los casos estén ejecutados, que cada fallo se explique y que no existan skip,
todo, expectativas de fallo ni cambios al producto para ocultar defectos.
Las correcciones funcionales y la incorporación a Actions se decidirán después
de revisar los hallazgos. Los resultados de esta corrida se registran aparte.
