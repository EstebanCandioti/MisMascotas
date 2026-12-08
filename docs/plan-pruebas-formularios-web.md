# Cobertura de formularios web por módulo

## Objetivo y alcance
Ampliar pruebas de interacción y envío de los formularios de eventos clínicos, recordatorios, fotos, álbumes y login/2FA. Se conserva la cobertura de mascotas ya implementada y las suites de API, contratos, permisos y presentación.

## Fases
1. Agregar y ejecutar las pruebas antes de modificar lógica para distinguir controles existentes de brechas reales.
2. Corregir únicamente fallos demostrados en el formulario correspondiente, sin duplicar validaciones del servidor ni cambiar contratos.
3. Ejecutar tipos, lint, autenticación y suite completa. Agregar las regresiones al manifiesto obligatorio de CI.

## Casos
- Eventos clínicos: fecha inexistente/futura, fecha y hora vacías, peso fuera de rango y campos obligatorios por tipo mediante submit directo, más recuperación con datos válidos.
- Recordatorios: fecha inexistente/pasada, fecha y hora vacías, título inválido y mascota ausente mediante submit directo, más un guardado futuro válido.
- Fotos: URL vacía o inválida con submit directo y recuperación sin perder datos.
- Álbumes: nombre vacío/espacios y mascota ausente con submit directo; nombre válido conservando su mascota.
- Login/registro/2FA: credenciales incompletas o inválidas, código incompleto/no numérico, cero inicial, confirmación de contraseña, espera y agotamiento de intentos, rechazo recuperable y exclusión de envíos simultáneos.

## Restricciones y éxito
Usar los formularios e inputs reales de React, sin cambiar type ni simular FormData. Fijar el reloj en pruebas temporales y no usar cuentas ni servicios reales. Un rechazo no debe invocar el guardado; los casos válidos deben conservar datos. No modificar backend ni publicar cambios. Documentar los fallos observados antes de corregirlos y el resultado final.

## Hallazgos de la primera ejecución

48 casos iniciales: 40 aprobados y 8 fallidos. Siete fallos corresponden a envíos directos en autenticación (tres de credenciales y cuatro de formato del código). El octavo es una consulta ambigua de la prueba de recordatorios: el rechazo ya funciona, pero hay dos avisos con role=alert. Se corrige la consulta sin modificar la lógica del recordatorio.

Correcciones de producto: submitCredentials comprueba la validez del formulario nativo también ante envío directo; submitCode exige seis dígitos antes de llamar verifyCode, conservando ceros iniciales. Se mantienen el bloqueo de intentos agotados, el reloj y la protección de envíos simultáneos. No se modifica la validación del servidor ni los contratos.

## Resultado final

- 52 casos nuevos aprobados: eventos clínicos 13, recordatorios 9, fotos 5, álbumes 4 y autenticación 21.
- Tipos y lint aprobados; autenticación existente 27/27 y build Windows aprobado.
- Suite completa: 668 aprobadas, ninguna fallida y 9 omitidas previas, de 677 casos en 55 archivos.
- Regresiones obligatorias de CI: 127/127 en 14 archivos; se verificó que omitir un caso nuevo hace fallar el control.
- No se ejecutó QA manual ni se modificó el backend. Cambios locales sin commit ni publicación.
