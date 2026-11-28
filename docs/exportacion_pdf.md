# Exportación del historial clínico a PDF

## Alcance acordado

La exportación es gratuita e ilimitada para Free y Premium. Propietario, Familia y Cuidador pueden descargar el historial de una mascota mientras conserven acceso de lectura. La autorización se comprueba en cada solicitud.

Para el MVP, el PDF no lleva foto. Por decisión del usuario, tampoco incluye datos del propietario. La cabecera muestra nombre de la mascota, fecha de generación según Buenos Aires y cantidad de registros. Las fechas se presentan como `dd/MM/yyyy`, sin horario. El cuerpo incluye todos los eventos clínicos visibles, del más reciente al más antiguo; los empates se ordenan por UUID. Cada página lleva “MisMascotas App”, la fecha de generación y su numeración al pie.

### Presentación visual

El generador conserva Apache PDFBox 3.0.8 y la fuente ya embebida. No se agregaron dependencias, fuentes, imágenes ni archivos de recursos. La marca aparece en mayúsculas pequeñas y grises, seguida del título grande en violeta `#3D2A9E`, elegido para este PDF, y una línea negra gruesa. La etiqueta «MASCOTA» aparece pequeña y gris, con espaciado entre letras; debajo, el nombre completo conserva su tamaño y negrita y ocupa el segundo nivel de jerarquía. Fecha de generación y cantidad de registros se presentan juntas en una línea gris.

Cada registro tiene fecha destacada a la izquierda y tipo en mayúsculas a la derecha, con espaciado entre letras. Las etiquetas grises y los valores negros ocupan columnas alineadas. Título y tipos comparten el único color de acento; los textos también se distinguen por tamaño, peso y contenido al imprimir en blanco y negro.

`Estilos`, dentro de `GeneradorHistorialPdf`, centraliza tamaños, colores y distancias. La negrita refuerza el contorno de la fuente embebida existente. No requiere otra fuente. El DTO recibido no contiene especie, raza, nacimiento ni sexo, por lo que esos datos no se muestran ni se agregaron consultas para obtenerlos.

El bloque se mide antes de dibujarlo. Si cabe en una página A4 pero no en el espacio restante, pasa completo a la siguiente. Solo un registro que por sí solo excede una A4 puede dividirse, según lo acordado: repite fecha, tipo y etiqueta del campo y se identifica como continuación. No se reduce la letra ni se recorta contenido. El total de páginas se obtiene directamente de `PDDocument.getNumberOfPages()` al finalizar el cuerpo.

Esta decisión ajusta RN-046 del CU12: su versión anterior pedía foto y datos del propietario. Se mantienen RN-016, gratuidad, y RN-045, generación bajo demanda sin conservar copia.

## Endpoint

`GET /mascotas/{mascotaId}/historial-clinico/pdf`

Requiere `Authorization: Bearer <accessToken>`. La mascota se identifica con un UUID válido. No recibe cuerpo ni filtros. Para aceptar tanto el documento como los errores, el cliente puede enviar `Accept: application/pdf, application/json`.

Respuesta correcta:

```http
HTTP/1.1 200 OK
Content-Type: application/pdf
Content-Disposition: attachment; filename="historial-clinico-{mascotaId}.pdf"
Content-Length: <cantidad de bytes>
Cache-Control: no-store
```

El cuerpo son los bytes del PDF. No se devuelve JSON, base64 ni un enlace de descarga. `Content-Disposition` está expuesto por CORS para que la web pueda leer el nombre de archivo. Las otras reglas de autenticación y los orígenes CORS se conservan.

La web solicita el archivo después de confirmar Exportar en el historial. Luego descarga el cuerpo binario con el nombre indicado. Compartir el archivo se realiza desde el dispositivo; no se crean enlaces compartidos en el servidor.

## Contenido del documento

Cada evento incluye fecha y tipo y sus campos clínicos no vacíos: nombre, dosis, peso en kg, motivo, diagnóstico y observaciones. No se imprimen valores `null`. Los saltos de línea y textos largos se distribuyen en las páginas sin recortar el historial.

Quedan fuera los eventos eliminados, otras mascotas, recordatorios, álbumes, badges y adjuntos. Tampoco se imprimen nombres, emails o IDs de usuarios que registraron los eventos. La exclusión de datos del propietario afecta los campos incorporados por el sistema; no se altera ni se redacta el texto clínico que el usuario haya escrito en observaciones.

La fuente está embebida y admite tildes y caracteres habituales del español. Si un símbolo no tiene glifo disponible, se representa con su código Unicode, por ejemplo `[U+1FA7A]`, para no provocar un error ni eliminarlo silenciosamente. No se descargan fuentes ni imágenes durante la solicitud.

## Errores

Los errores conservan el formato JSON `codigo`, `mensaje` y `timestamp`.

| HTTP | Código / situación |
|---|---|
| 400 | `ERROR_VALIDACION`: UUID de mascota inválido. |
| 401 | Sesión ausente o inválida. |
| 403 | `ACCESO_DENEGADO`: mascota ajena o vínculo revocado. |
| 404 | `RECURSO_NO_ENCONTRADO`: mascota inexistente o eliminada. |
| 409 | `HISTORIAL_SIN_REGISTROS`: no hay eventos clínicos visibles, incluidos los casos con todos eliminados. |
| 500 | `ERROR_INTERNO`: fallo de consulta o generación. No se devuelve un documento parcial ni se audita éxito de generación. |

Historial vacío:

```json
{
  "codigo": "HISTORIAL_SIN_REGISTROS",
  "mensaje": "La mascota no tiene registros clínicos para exportar.",
  "timestamp": "2026-11-28T20:00:00Z"
}
```

## Generación y auditoría

`ConsultaHistorialPdfService` obtiene una vista consistente y de solo lectura de la mascota y su historial, mediante `AccesoMascotaService` y el repositorio clínico existente. El DTO interno contiene solo los datos del documento.

`GeneradorHistorialPdf` usa [Apache PDFBox 3.0.8](https://pdfbox.apache.org/3.0/getting-started.html). El documento, la caché de streams y la salida se mantienen en memoria. No se guarda PDF en disco, base de datos, S3, logs ni caché de aplicación. Las fuentes se leen del JAR de la dependencia. Los archivos de muestra escritos por las pruebas están limitados a `backend/target/pdf-muestras` y no son parte del flujo de producción.

Después de generar todos los bytes se encola una auditoría con acción `EXPORT`, entidad `historial_clinico`, ID de mascota y actor autenticado. El payload incluye solo `generadoEn` y `cantidadEventos`. No guarda bytes del PDF, base64, observaciones clínicas ni datos de cabecera.

La cola se confirma en una transacción independiente y su procesador existente reintenta fallos al escribir el log, conservando idempotencia por evento. Si no se puede insertar el evento en la cola, se entrega el PDF ya generado y se registra un error técnico con actor, mascota y fecha, siguiendo CU24. En ese caso el evento no quedó persistido y no tiene reintento automático; requiere revisión del registro técnico. No se afirma que la auditoría se haya guardado.

La auditoría representa la generación completada del archivo. El backend no puede confirmar que el navegador terminó de guardarlo en el dispositivo.

No se modifica el historial, peso, plan, pagos ni permisos al exportar. No se requiere migración: `EXPORT` se incorpora al enum Java y las columnas existentes son texto. Flyway continúa en V12.

## Pruebas y Postman

- `GeneradorHistorialPdfTests`: abre PDFs reales, verifica texto, tildes, fecha argentina, campos opcionales, símbolos, texto largo, varias páginas y numeración. Genera muestras para revisión visual.
- `ExportacionPdfPostgresIT`: HTTP con PostgreSQL real para los tres perfiles, Free/Premium, repeticiones, aislamiento, revocación con el mismo JWT, historial vacío, eliminados y rechazo sin auditoría. Compara filas clínicas antes y después, valida que no haya imágenes ni identidades de usuarios y prueba fallos/reintentos de auditoría y generación.
- El workflow de CI incluye ambas clases. `ci/verificar_pdf_qa.py` amplía la prueba de entrega Docker con descargas binarias y casos de permisos, vacío y metadatos.

Importar [MisMascotas Exportacion PDF](../postman/MisMascotas%20Exportacion%20PDF.postman_collection.json) y usar el entorno **MisMascotas Local**. Completar `email` y `password`, ejecutar 00-01, copiar el código de Mailpit a `rec04Codigo` y ejecutar 00-02. La verificación guarda `accessToken` en el entorno. Confirmar sesión con 00-03.

Ejecutar completa la carpeta **01 — Exportación PDF MVP** con Runner. Requiere una cuenta QA con al menos un lugar libre para crear mascota. Crea su mascota y tres eventos, verifica el PDF y los errores esperados y elimina lógicamente los datos de prueba. No requiere completar IDs manualmente.

Para descargar un archivo manualmente, ejecutar hasta 06 y usar **Send and Download** antes de terminar la carpeta. Postman verifica estructura binaria y cabeceras; el contenido clínico, los permisos compartidos y la ausencia de cambios se comprueban además en Java/PostgreSQL y Docker.

### Validación del 28 de noviembre de 2026

| Ejecución | Resultado |
|---|---|
| Suite completa del workflow | 860 pruebas, sin fallos, errores ni omitidas. Incluye los 3 casos del generador y los 11 HTTP/PostgreSQL nuevos. |
| Postman mediante Newman | 18 solicitudes y 28 verificaciones de exportación aprobadas. Login, código de Mailpit y sesión del entorno también verificados. |
| Revisión visual | Todas las páginas de una muestra corta y otra de seis páginas, sin recortes, superposiciones o problemas con tildes. |
| Imagen Docker aislada | Descarga PDF, permisos, revocación, historial vacío y metadatos de auditoría correctos. Regresión de Premium, cuidado compartido, recurrencias y calendario aprobada. |
| QA local | Backend `mismascotas-backend:pdf-validacion` saludable; descarga real HTTP 200 y PDF abierto correctamente, sin cambios en los eventos clínicos. Flyway V12 y volumen existente conservados, con respaldo previo verificado. |

Ajuste visual posterior del mismo día: fechas visibles sin horario, mayor separación tras cada línea divisoria y pie “MisMascotas App” con numeración alineada a la derecha. Se ejecutaron nuevamente los 14 casos de PDF/HTTP/PostgreSQL y se inspeccionaron todas las páginas de las dos muestras. QA quedó actualizado a `mismascotas-backend:pdf-estetica`; una descarga real confirmó el pie y la fecha sin horario, sin cambios clínicos.

Rediseño posterior: 15 pruebas PDF/HTTP/PostgreSQL aprobadas. La muestra de 32 registros ocupa 11 páginas y cada registro conserva nombre y observaciones en la misma página. Se revisaron visualmente sus 11 páginas, la muestra corta y las cuatro páginas del caso excepcional. QA quedó saludable con `mismascotas-backend:pdf-rediseno`; una descarga real HTTP 200 confirmó título, pie y numeración en todas sus páginas, sin modificar el historial.

Identidad de color: se reemplazó el acento verde por `#7955F8`, el violeta principal del front web. Las cuatro pruebas del generador pasaron nuevamente y la comparación de las 16 páginas de muestra confirmó cambios solo en los píxeles del acento. QA quedó actualizado a `mismascotas-backend:pdf-violeta`, con el color RGB comprobado en el PDF descargado.

### Casos de diseño y prueba en papel

Se ejecutaron las seis pruebas actuales de `GeneradorHistorialPdfTests`, sin fallos, errores ni omisiones. Esta ejecución comprueba la generación del documento; no representa una nueva ejecución de la suite completa ni de las pruebas HTTP/PostgreSQL.

| Caso | Comprobación y resultado |
|---|---|
| 32 registros, 11 páginas | Cada registro conserva nombre y observaciones completos en la misma página. Numeración correcta. |
| Nombre de mascota de 100 caracteres | Nombre completo en dos líneas, con sus caracteres dentro de los márgenes. |
| Observaciones de 255 caracteres | Texto completo en varias líneas, dentro de la columna de valores y sin invadir las etiquetas. |
| Un registro mayor que una hoja A4 | Se conserva todo el texto en cuatro páginas, con indicación de continuación. Es la excepción acordada al bloque indivisible. |

Se renderizaron y revisaron las muestras con acento `#3D2A9E`. La comparación del texto de todas las páginas confirmó que estas variantes conservaron el contenido y la paginación de los PDFs generados por Java. Tras aprobar el diseño, se aplicó `#3D2A9E` en la constante de producción del generador y se separó la etiqueta «MASCOTA» del nombre. Los datos de las muestras son ficticios.

La impresión física queda **pendiente por decisión del usuario**. La única impresora física disponible, MP-4200 TH, es monocromática y utiliza papel de tickets de 48/80 mm. No se imprimió el documento ni se validó el violeta en papel A4 a color. La revisión digital no sustituye esa comprobación.
