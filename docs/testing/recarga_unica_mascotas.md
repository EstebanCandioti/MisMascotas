# Recarga única del listado de Mascotas

## Decisión del 05/12/2026

Mientras una recarga del listado siga pendiente, las llamadas adicionales a reload
reutilizan la misma promesa y no originan otro GET /mascotas. Al terminar, tanto
con éxito como con error, se permite iniciar una recarga nueva. El bloqueo se
implementa en el hook, no solo deshabilitando un botón de la interfaz.

La regla se aplica por instancia y ciclo habilitado del módulo. Al deshabilitar o
desmontar el módulo, las respuestas de ese ciclo dejan de ser vigentes. Un nuevo
ciclo no debe reutilizar una consulta de una sesión anterior. La respuesta antigua
se ignora y su finalización no libera por accidente el bloqueo de la carga nueva.
Este cambio no incorpora cancelación HTTP; una consulta antigua ya enviada puede
seguir en red aunque deje de ser vigente.

## Alcance

Se modifica solo reload y su vigencia durante el ciclo del hook. No se cambia la
preparación HTTP, autenticación, Zod, mutaciones ni las consultas individuales.
El caso A previo forzaba dos solicitudes simultáneas: se reemplaza por la expectativa
de una sola consulta, por decisión del usuario, no por adaptar la prueba al código.
No se había identificado un recorrido normal de interfaz que reprodujera A.

## Verificación

1. Dos llamadas simultáneas comparten promesa, una consulta y el resultado.
2. Una nueva llamada después de terminar sí origina una consulta nueva.
3. Un rechazo asíncrono libera el bloqueo y permite reintentar.
4. Una excepción síncrona también libera el bloqueo.
5. Un cambio de ciclo ignora la respuesta anterior y protege la recarga vigente.

Se declaran y ejecutan las pruebas antes de corregir la implementación. Se conserva
el fallo del alta pendiente tras deshabilitar, que no pertenece a esta corrección;
su nombre se aclara para no afirmar que automatiza un cierre de sesión real.

## Resultado de la implementación

Antes de modificar el hook, los cinco casos declarados dieron tres aprobados y
dos fallidos. Después aprobaron los cinco. TypeScript y ESLint aprobaron.
Suite completa: **124 casos, 105 aprobados, 19 fallidos, cero omitidos**.

Se verificó que los diecinueve fallos restantes corresponden exactamente a los
anteriores, excluyendo el caso A sustituido por la regla acordada de una consulta.
El alta pendiente tras deshabilitar sigue fallando y no se da por corregida.
Se agregaron cuatro casos netos; el contador de casos no es directamente igual al
inicial. La evidencia inicial se conserva y la corrida nueva se guarda en
[vitest.json](evidencias/mascotas-web-2026-12-05/recarga-unica/vitest.json).

El reporte visual de .vitest/mascotas está actualizado; recargar su pestaña para
leer la ejecución nueva. No se realizó commit ni push.

### Repetir solo esta comprobación

Desde frontend-web:

```powershell
npm run test:mascotas -- tests/mascotas/estado.test.tsx -t "Recarga única"
```

El filtro ejecuta los cinco casos y deja ocho fuera de esa selección. La suite
completa, ejecutada por separado, no tiene casos omitidos.
