# Ver resultados de pruebas por módulo

## Organización

Cada módulo conserva su configuración, nombre y reporte. Mascotas es el primer
módulo incorporado: no se presenta una cobertura de módulos que todavía no tienen
suite. Su reporte está en `frontend-web/.vitest/mascotas/index.html`.

## Uso habitual: revisar una ejecución terminada

Desde frontend-web:

```powershell
# Usar la copia del backend que corresponda a esta revisión.
$env:MASCOTAS_BACKEND_DIR = 'D:/AAAIES/PP 2/backend'
npm run test:mascotas:reporte
```

El comando genera el HTML y `resultados.json`, incluso si hay pruebas fallidas.
Conserva el código de salida de Vitest: un fallo no se transforma en éxito por
haber generado el reporte. El archivo HTML es autocontenido y puede abrirse en
el navegador o compartirse como archivo. Para verlo mediante una URL local:

```powershell
npm run reporte:mascotas:ver
```

Abrir http://127.0.0.1:51205/. El servidor solo escucha en la computadora local.
Esta vista corresponde a la ejecución guardada: no se actualiza hasta generar
otro reporte. La fecha y duración pertenecen a esa corrida, no al momento de abrirlo.

## Qué revisar

1. Resumen: cantidad de pruebas aprobadas, fallidas, omitidas y duración.
2. Marcar **Fail** y **Only Tests**. Fail por sí solo filtra archivos; combinados muestran los casos fallidos (20 en la ejecución inicial).
3. Expandir un archivo y seleccionar un caso para ver su error.
4. En el error, comparar el resultado esperado con el recibido; el detalle
   técnico incluye ubicación y pila cuando están disponibles.
5. Consultar [el informe de hallazgos](resultados_mascotas_web_2026-12-05.md)
   para interpretar el motivo, la referencia y la prioridad: varias pruebas
   fallidas pueden corresponder al mismo problema.

La interfaz nativa de Vitest está en inglés. Los nombres de las pruebas y la
documentación del proyecto están en español. Los mensajes técnicos del ejecutor
pueden permanecer en inglés; no se reemplazan ni ocultan para simplificarlos.

## Mientras se corrige: interfaz en vivo

```powershell
npm run test:mascotas:ui
```

Usar la URL que imprime Vitest; puede incluir un token local. Permite reejecutar
pruebas seleccionadas y actualiza resultados mientras el proceso está activo.
El reporte guardado se visualiza en otro puerto para no interferir con esa vista.

## Alcance y mantenimiento

Los reportes muestran la suite de Vitest. TypeScript y ESLint se ejecutan con
`npm run check:mascotas` y su estado se registra aparte: no se inventan como casos
funcionales aprobados dentro del contador. Tampoco se confunden pruebas fallidas
con defectos independientes. El informe inicial sigue siendo evidencia histórica.

Se usa @vitest/ui de la misma versión que Vitest y el reporte nativo, sin crear
un panel propio que haya que mantener. Las carpetas .vitest se excluyen de Git;
las configuraciones y esta guía sí se versionan. En una futura CI se pueden guardar
los reportes como artefactos de cada ejecución. No se modifica Actions en esta fase.

Referencia: https://vitest.dev/guide/ui

## Verificación de la vista inicial

Se comprobó el resumen de 120 casos (100 aprobados y 20 fallidos), el filtro
Fail + Only Tests y la apertura del error de concurrencia, con esperado Actual
y recibido Antigua. TypeScript y ESLint aprobaron con las configuraciones nuevas.
El reporte conserva las mismas pruebas y estados del informe anterior.

En esta versión, el indicador Time del dashboard nativo mostró 505 ms, que no
corresponden a la duración total de la ejecución (54,27 s). Para comparar rendimiento
se utiliza el resumen de la terminal o la diferencia entre startTime y endTime
del JSON; no interpretar ese indicador del dashboard como duración total.


## Cobertura ampliada de frontend web

La cobertura de seis módulos y el resumen de CI se documentan en [frontend_web_ci.md](frontend_web_ci.md). Usar `npm run test:web:reporte` y `npm run reporte:web:ver` para el informe conjunto en el puerto 51206. El informe anterior de Mascotas sigue separado en 51205.
