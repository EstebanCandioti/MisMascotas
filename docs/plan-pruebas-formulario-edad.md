# Pruebas de edad desde el formulario

## Objetivo
Trasladar los casos desestimados de fecha ficticia y futura a pruebas de interacción de PetFormDialog. Probar entrada, controles nativos y guardado; no inyectar fechas inválidas directamente en la presentación.

## Alcance y decisiones
- Mantener las pruebas existentes del botón Guardar para edad negativa, fraccionaria, fecha futura y edad cero.
- Agregar pruebas con el input real de fecha: una fecha inexistente o mal formada queda vacía por el control HTML y no debe guardarse.
- Complementar con submit directo para verificar la validación propia del formulario, sin cambiar el tipo del input ni reemplazar FormData. Si aparece una brecha real, corregir solo esa validación faltante.
- Comprobar hoy, año bisiesto y edad cero como valores admitidos.
- Retirar los dos casos omitidos y el caso de fecha sin formato de la suite de presentación; su cobertura de entrada pasa al formulario. Conservar las pruebas de formato de edades válidas, unidades desconocidas, recuperación de avatares y permisos en sus capas correspondientes.
- No cambiar backend ni petAgeLabel. Sin commit ni publicación en esta tarea.

## Validación y CI
Ejecutar primero los casos nuevos para identificar qué controles ya funcionan, aplicar solo correcciones necesarias y ejecutar tipos, lint y suite completa. Incorporar las nuevas regresiones al manifiesto obligatorio de CI; el descubrimiento automático de la suite ya incluye tests/mascotas.

## Hallazgo previo a la corrección

Primera ejecución de 13 casos: 10 aprobados y 3 fallidos. Las edades negativas y fraccionarias y la fecha futura ya se rechazan en submit directo. La brecha es la fecha vacía en modo Fecha de nacimiento: el input real descarta `2026-02-30` y `no-es-fecha`, pero al saltear la validación HTML el handler guardaba fechaNacimiento=null. Se agrega únicamente el rechazo de fecha vacía en ese modo; No informar conserva el comportamiento permitido. No se altera el tipo del input en las pruebas ni se modifica el cálculo de edad.

## Resultado final

13/13 casos nuevos aprobados; 98 pruebas relacionadas aprobadas; tipos y lint aprobados. Suite completa: 616 aprobadas, 0 fallidas y 9 omitidas previas sobre 625 casos. Las 75 regresiones obligatorias de CI aprueban. Las pruebas trasladadas ya no quedan omitidas en presentación: su comportamiento de entrada se comprueba desde el formulario.
