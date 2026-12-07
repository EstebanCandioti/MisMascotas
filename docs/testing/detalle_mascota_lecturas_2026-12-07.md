# Detalle de mascota: respuestas tardías

## Objetivo y alcance

Corregir el fallo por el que la respuesta de una mascota anterior reemplazaba el detalle de la ruta actual. Se aplica el criterio utilizado en el visor de fotos únicamente a la lectura del detalle.

## Implementación

- `getPet` y `PetsController.loadPet` aceptan una señal opcional, transmitida hasta el cliente HTTP existente.
- Cada consulta tiene su propio `AbortController`. Cambiar de ruta, desmontar o reintentar invalida y cancela la consulta anterior.
- Antes de aplicar un resultado, error o finalización, se comprueba la identidad y vigencia de la consulta. Esto protege también frente a un transporte que ignore la cancelación.
- La vista solo muestra el detalle cuyo identificador coincide con la ruta actual.
- No se modifica la lógica de creación, edición, eliminación ni renovación de sesión.

## Validación

La regresión existente comprueba que la respuesta tardía de A no reemplaza a B. Se agregan cinco casos: errores tardíos 403 y 500 sin alterar la carga actual; cambio de ruta y desmontaje; transmisión de la señal al transporte; cancelación anterior al envío. Los archivos ya forman parte del descubrimiento automático de CI.

Tipos y lint: `npm run check:web`. Suite completa: `npm run test:web:reporte`, con `FRONTEND_BACKEND_DIR` apuntando al backend canónico.

Resultado local: tipos y lint aprobados. Suite completa: 586 casos, 572 aprobados, 5 fallos previos y 9 omitidos. La regresión del detalle y los cinco casos agregados aprueban; los fallos pendientes corresponden a eliminación (2), edad (2) y orden de recordatorios (1).
