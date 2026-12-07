# Descarga del historial antes de eliminar una mascota

## Objetivo
Ofrecer una copia opcional del historial clínico desde la confirmación de eliminación, antes de que la mascota deje de estar disponible para exportación.

## Contrato
GET `/mascotas/{id}/historial-clinico/pdf`, con Bearer, sin filtros ni cuerpo. El éxito se lee como Blob y los errores como JSON. El backend determina contenido, orden, diseño y auditoría; la web no genera el documento ni descarga fotos. Un 409/HISTORIAL_SIN_REGISTROS informa que no hay eventos activos.

## Implementación acordada
1. Ampliar el cliente compartido para respuestas binarias conservando renovación, errores y cancelación.
2. Agregar la operación de exportación al módulo clínico y la descarga local mediante una URL temporal.
3. Extraer el diálogo de eliminación para administrar la descarga y sus estados. Deshabilitar descargar y eliminar durante la exportación; cancelar permite abandonar la lectura. No eliminar automáticamente después de descargar.
4. Mantener el diálogo abierto ante errores y permitir reintentar o eliminar sin exportar.
5. Probar HTTP binario, errores JSON, renovación, descarga, exclusión de acciones y cancelación. Las pruebas quedan incluidas en la suite web de CI por descubrimiento automático.

## Criterios de éxito
Solo se ofrece desde la confirmación existente del propietario, sin exigir Premium. Una respuesta fallida no descarga archivos ni elimina la mascota. Cerrar o cambiar de mascota cancela la consulta y descarta resultados tardíos. Tipos y lint aprobados; no introducir fallos adicionales en la suite.

## Resultado de implementación y validación

Implementado en el diálogo extraído `features/pets/pet-delete-dialog.tsx`, la operación `exportarHistorialClinico`, el adaptador de descarga `descargar-historial.ts` y `apiRequestBlob` en el cliente compartido. El nombre de descarga usa el nombre de la mascota: `historial-clinico-Luna.pdf`. Se conservan acentos y se normalizan caracteres incompatibles con nombres de archivo; se limita la longitud y se usa `mascota` como respaldo si el nombre queda vacío. El UUID se utiliza únicamente para identificar el recurso en la petición. El enlace y la URL temporal se liberan después del clic. Cancelar o desmontar invalida la lectura y descarta un Blob tardío.

- 23 pruebas nuevas: 10 de HTTP binario, errores y autenticación; 3 de descarga y recursos temporales; 10 de interacción del diálogo.
- 50 pruebas relacionadas aprobadas, incluyendo cancelación y la oferta de descarga existente.
- `npm run check:web`: aprobado.
- `npm run test:auth`: 27/27 aprobadas.
- `npm run build:windows`: aprobado.
- Suite web completa: 609 casos, 597 aprobados, 3 fallos previos (edad inválida, edad futura y orden de ocurrencias) y 9 omitidos.

La prueba manual con backend real queda pendiente. No se modificó el generador ni se verificó visualmente el contenido de un PDF real en esta tarea; los contratos binarios y los rechazos se probaron con respuestas HTTP controladas.

## Ajustes finales y CI

El botón de descarga queda centrado y separado de las acciones de confirmación, con padding interno de 14px por 24px y altura mínima de 52px. Se agregaron seis casos de nombre de archivo (acentos, caracteres especiales, controles, puntos finales, nombre vacío y longitud máxima). Las 29 pruebas de PDF quedan requeridas en el manifiesto de CI junto con las 31 anteriores. Validación final: 60/60 regresiones requeridas; suite completa de 615 casos con 603 aprobados, 3 fallos conocidos y 9 omitidos. Tipos y lint aprobados.
