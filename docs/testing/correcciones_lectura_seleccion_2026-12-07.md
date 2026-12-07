# Corrección de selección de mascota y lectura del visor de fotos

Fecha: 2026-12-07. Base: d0dfa4d. Alcance: frontend-web.

Plan original y criterios: [plan técnico](../plan-correcciones-recordatorio-lectura-foto.md).

## Resultado funcional

- El alta de recordatorio conserva el ID de la mascota elegida aunque la colección autorizada cambie. La opción ausente se muestra deshabilitada y Guardar queda bloqueado. El submit verifica de nuevo la autorización y toma el ID del estado, evitando una reasignación por el DOM. Al recuperar el permiso vuelve la misma selección; elegir otra mascota es una acción explícita.
- RemindersView transmite aptas al formulario; la edición conserva su asociación y el padre mantiene su guarda antes de mutar.
- El visor usa useDetalleFoto para administrar solo lectura. Cada apertura tiene un AbortController y una identidad de consulta. Abrir otra foto, cerrar, cambiar de álbum, revocar acceso o desmontar aborta e invalida la anterior.
- La comprobación de vigencia incluye éxito, error y finally; las respuestas que ignoran abort tampoco pisan la foto ni el estado de carga actual. La clave de álbum oculta el estado anterior al cambiar de ruta, y volver a un álbum no reabre el visor anterior.
- getPhoto transmite el AbortSignal al cliente. api-client conserva el aborto de GET/HEAD como cancelación y verifica la señal antes de enviar, después de preparar la autenticación, al recibir respuesta, al consumir cuerpo y antes de reintentar. Un 401 de una lectura ya cancelada no renueva ni reintenta. Cancelar una lectura no aborta la renovación compartida ni otra lectura válida.

No se refactorizó el listado general de fotos ni se incorporaron ocurrencias. Guardar y eliminar quedan fuera de la cancelación. updateAlbum, removeAlbum, addPhoto, removePhoto, createPhoto y deletePhoto mantienen su código literalmente, comprobado contra HEAD anterior a la corrección. Cerrar el visor tras una eliminación exitosa solo cierra su lectura; no cancela la eliminación.

## Evidencia antes y después

Las dos reproducciones se incorporaron a tests/permisos/regresiones-seleccion-lectura.test.tsx antes de editar producción. Ambas fallaron con el código previo: un pedido terminado con el ID de otra mascota y la respuesta de A reemplazando B. Ambas pasaron después de corregirlo. Se añadieron luego los demás casos de pérdida/recuperación de permisos, cierre, transporte, errores y ciclo de vida.

| Comprobación | Resultado |
|---|---|
| Casos nuevos | 31 aprobados, cero fallidos u omitidos |
| Suites afectadas | 176 aprobados en 18 archivos |
| Suite web completa | 566 aprobados, seis fallidos anteriores, nueve omitidos anteriores; 581 casos en 46 archivos |
| JSON y JUnit | Coinciden los 581 casos |
| TypeScript y ESLint | Aprobados |
| Autenticación Node | 27 aprobados |
| Build de producción Windows | Aprobado |
| Funciones de escritura de fotos/álbumes | Seis conservadas sin modificaciones |

La suite completa termina con código 1 por los seis errores anteriores. No se agregaron skips ni se declara verde. Los 31 casos nuevos están incluidos por la configuración CI existente; no hubo que ampliar el descubrimiento.

## Trazabilidad de tareas

| ID | Estado | Evidencia |
|---|---|---|
| T01 | Completada | Plan escrito primero; árbol inicial limpio; línea base anterior documentada |
| T02 | Completada | Dos regresiones fallidas antes y aprobadas después; logs locales conservados |
| T03 | Completada | Cuatro casos nuevos R01–R04 en formulario: pérdida, submit directo, recuperación, elección explícita, reordenamiento y asociación fija en edición |
| T04 | Completada | Prueba con contexto real Familia → Cuidador y recuperación; ID y borrador conservados, botón bloqueado durante pérdida |
| T05 | Completada | Diez casos en cancelacion-api.test.ts: signal idéntico, GET/HEAD previos, fetch/cuerpo abortados, 401 cancelado, renovación compartida y errores reales |
| T06 | Completada | Hook dedicado con identidad de consulta, cancelación propia y estado identificado por álbum |
| T07 | Completada | Integración del visor y prueba real de cierre con getPhoto simulado que ignora signal |
| T08 | Completada | Catorce casos de lectura: orden de respuestas, error/finally anterior, cambio de álbum, revocación, desmontaje, errores vigentes, transporte que respeta aborto, dos consumidores y StrictMode |
| T09 | Completada | 176 casos afectados aprobados; las 86 pruebas previas de permisos siguen aprobadas junto con tres regresiones nuevas |
| T10 | Completada | Tipos, lint, auth y build pasan; informe completo conserva exactamente los seis fallos y nueve omisiones anteriores |
| T11 | Completada | Diff revisado, funciones de escritura comparadas y evidencia JSON registrada |
| T12 | Entrega en commit local | Commit de esta tarea titulado Conservar mascota del recordatorio y cancelar lecturas obsoletas de fotos; sin push |

## Archivos de implementación

- features/reminders/reminder-form-dialog.tsx y components/screens/reminders-view.tsx: selección y lista autorizada.
- features/photos/use-detalle-foto.ts: ciclo de vida exclusivo de lectura.
- features/photos/api.ts y lib/api/api-client.ts: transporte y propagación del aborto de lectura.
- components/screens/album-detail-view.tsx: integración del visor; funciones de escritura conservadas.

## Reproducción

Desde frontend-web, en PowerShell:

```powershell
$env:FRONTEND_BACKEND_DIR = 'D:\AAAIES\PP 2\backend'
npm run check:web
npx vitest run --config vitest.web.config.ts tests/fotos tests/permisos tests/recordatorios/formulario.test.tsx tests/recordatorios/api.test.ts
npm run test:web:reporte
npm run test:auth
npm run build:windows
```

Los 176 casos corresponden al comando enfocado de arriba; el comando que incluye todo tests/recordatorios también encuentra el fallo anterior del ordenamiento de ocurrencias. El informe web completo es el que prueba que no se ocultó ni se convirtió en aprobado.

[Evidencia estructurada](evidencias/correcciones-lectura-seleccion-2026-12-07/resultado.json). Informes locales completos en frontend-web/.vitest/web y logs .vitest/correcciones-*.log. Los recursos QA del usuario no se alteraron; las carreras se verificaron con componentes, hook y cliente reales, usando respuestas controladas. La cobertura de cancelación es de lectura del detalle; no afirma resolver operaciones de escritura pendientes.

## Fallos anteriores conservados

1. Respuesta del detalle anterior que sustituye la mascota de la ruta actual.
2. Aviso de pérdida de acceso compartido al eliminar mascota.
3. Oferta de exportación del historial antes de eliminar.
4. Edad para fecha imposible 2026-02-30.
5. Edad para fecha futura 2026-12-06 con el reloj fijo de pruebas.
6. Orden de ocurrencias por inicio de serie en lugar de fechaProgramada.
