# WEB-AUT-04 — Cobertura estática y pruebas para CI

## Alcance y fuente de expectativas

Se usa el ticket WEB-AUT-04, las decisiones aprobadas en WEB-AUT-03 y los contratos
`docs/desactivacion_cuenta_api.md` y `docs/control_sesiones.md` del backend de PP 2.
Backend local: `D:/AAAIES/PP 2/backend`, commit `054e191ceaebcf5a7b661e65fd14457be64f6a24`.
La pipeline ya referencia ese commit: no necesita cambiar de versión. Sí debe descargar su carpeta
`Exception`, además de `DTO`, para comparar el formato público de los rechazos.

Este trabajo modifica exclusivamente pruebas, configuración y documentación. No cambia lógica funcional,
no omite fallos, no agrega validadores de respuestas ni contacta cuentas o servicios reales.

## Criterios y trazabilidad

| Criterio o decisión | Prueba / comprobación | Límite |
| --- | --- | --- |
| Ubicación debajo de Cerrar sesión y apertura de confirmación | `cuenta/integracion.test.tsx` | Navegación Next simulada |
| Escribir exactamente desactivar; vacío, espacios, mayúsculas y texto incompleto no habilitan | `cuenta/dialogo.test.tsx` | Campo controlado real |
| Explicar sesiones, conservación de datos, renovaciones y ausencia de reembolso | `cuenta/dialogo.test.tsx` | Comprueba el texto visible; no ejecuta pagos |
| Cancelar y Escape antes del envío no desactivan | `cuenta/dialogo.test.tsx` | Sin solicitud DELETE |
| Bloquear formulario y cierre durante el envío; evitar duplicados | `cuenta/dialogo.test.tsx` | JSDOM adapta showModal; foco e inercia nativos requieren navegador |
| DELETE propio con Bearer, sin cuerpo ni ID; éxito 204 vacío | `cuenta/api.test.ts`, `cuenta/integracion.test.tsx` | Cliente HTTP real y fetch simulado |
| Formato público de errores con codigo, mensaje y timestamp | `cuenta/contrato.test.ts` | Comparación de declaraciones TS y Java; no JSON remoto |
| No limpiar ni anunciar éxito antes del 204 | `cuenta/integracion.test.tsx` | Promesa HTTP controlada |
| Free y Premium salen al login tras 204; no leen JSON ni hacen otro logout | `cuenta/integracion.test.tsx` | Perfil y respuesta HTTP simulados; no acredita cobertura abonada |
| Limpiar solo claves de autenticación y estado React | `cuenta/sesion.test.tsx` | Conserva una preferencia ajena a autenticación |
| Descartar contextos privados y no filtrar respuesta de A al ingresar B | `cuenta/datos-privados.test.tsx` | APIs de dominio simuladas |
| 409 y 500 conservan tokens, diálogo y acceso; reintento explícito puede terminar en 204 | `cuenta/integracion.test.tsx`, `cuenta/dialogo.test.tsx` | No fuerza errores reales de MP o PostgreSQL |
| Desconexión no afirma éxito ni estado activo; permite salir/reintentar | `cuenta/integracion.test.tsx`, `cuenta/dialogo.test.tsx` | Fallo de transporte simulado |
| Un perfil/401 tardío no recupera datos ni sustituye el éxito | `cuenta/sesion.test.tsx` | Concurrencia controlada |
| Sesión revocada: petición 401, refresh 401, sin bucle ni recuperación de acceso | `cuenta/sesiones-remotas.test.ts` | Prueba reacción del front; el servidor se simula |
| Varias peticiones comparten una renovación rechazada | `cuenta/sesiones-remotas.test.ts` | Dos peticiones concurrentes de una sesión |
| Cuenta ajena mantiene acceso y puede renovar | `cuenta/sesiones-remotas.test.ts` | Se conectan sesiones independientes al cliente en secuencia; no son navegadores reales |

## Comprobaciones estáticas

- `npm run typecheck:web`: TypeScript estricto y `exactOptionalPropertyTypes`; propiedades, argumentos,
  retornos, null, undefined y campos ausentes. No se crean tests que repitan esas comprobaciones.
- `npm run lint:web`: la política existente de símbolos sin usar; no se agregan reglas de estilo.
- `comprobarContrato`: se reutiliza el lector común, ampliado al directorio `Exception` y al archivo de tipos
  de errores. Sus reglas existentes de UUID/fechas, números, nulabilidad y omisión se conservan.
- DELETE no recibe body y el 204 no tiene DTO; no se inventa un modelo de éxito para compararlo.
- `ErrorResponse` tiene tres campos string presentes y no nulos según el contrato de errores publicado.
- Los metadatos de sesión y presentación se excluyen porque se compara `BackendErrorBody`.

## Integración en CI

- `tests/cuenta` ya pertenece al patrón de `vitest.web.config.ts`; la configuración de reportes lo hereda.
- El resumen incorpora Cuenta y sus fallos, además de los módulos existentes.
- Se amplía únicamente el sparse checkout del contrato con `Exception`; los disparadores, el commit de
  referencia y el tratamiento de fallos del workflow permanecen iguales.
- Se reutiliza `probarHttp` para la construcción de la solicitud. La adaptación de HTMLDialogElement
  se comparte entre pruebas del diálogo y de integración.
- Los resultados completos HTML, JSON y JUnit permanecen en `.vitest/web`, ignorada en Git y adjuntada
  como artifact en CI. La evidencia compacta versionable conserva conteos y nombres de fallos.

## Resultados y comparación con la línea base

La ejecución inicial se registró antes de ampliar las pruebas: TypeScript y ESLint aprobados;
Vitest con 342 aprobadas, 11 fallidas y 8 omitidas. Cuenta tenía 14 pruebas aprobadas.
El JSON inicial se conserva localmente en `frontend-web/.vitest/web-aut-04/inicial.json`.
Los resultados finales se agregan debajo después de terminar las comprobaciones.

## Cobertura real pendiente y decisiones de QA

La aplicación manual reportada por Esteban desactivó una cuenta y la otra sesión salió al intentar una
operación protegida. Eso no documenta por sí solo el estado HTTP del refresh ni completa la matriz Free/Premium.
El 409 real sigue pendiente de preparación segura y el 500 real fue postergado por Esteban.
Ambos errores sí tienen cobertura aislada en CI; no se marcan como probados en un backend real.

No se verifica aquí Mercado Pago, rollback de PostgreSQL, revocación real de todas las credenciales,
conservación real de cobertura/pagos ni aislamiento efectivo de otra cuenta en el servidor.
Tampoco se exige una notificación instantánea entre navegadores: la sesión remota se comprueba cuando
se envía una petición protegida. La validación al recuperar foco no forma parte de la implementación actual.

Para completar QA se requieren cuentas exclusivas, navegadores/perfiles independientes y rechazos
preparados con Esteban. No se solicitan credenciales ni se usan datos reales en las pruebas aisladas.


## Resultado final — 5 de diciembre de 2026

| Comprobación | Inicial | Final |
| --- | --- | --- |
| TypeScript estricto | Aprobado | Aprobado |
| ESLint | Aprobado | Aprobado |
| Cuenta WEB-AUT-04 | 14 aprobadas | 28 aprobadas, sin fallos ni omisiones |
| Vitest completo | 342 aprobadas, 11 fallidas, 8 omitidas | 356 aprobadas, 11 fallidas, 8 omitidas |
| Autenticación existente | No repetida al inicio | 27 aprobadas |

Se incorporaron 14 casos adicionales. La comparación por archivo y nombre confirma **0 fallos nuevos**
y **0 fallos resueltos**: siguen presentes los 10 fallos anteriores de Mascotas y el de orden de
ocurrencias de Recordatorios. No se corrigieron funcionalidades ni se ocultaron esos resultados.

El YAML se analizó con js-yaml y se comprobaron los disparadores, el commit fijado y la inclusión de Exception.
No se ejecutó actionlint en este trabajo ni se repitió el build de producción. El paso de build existente
de la pipeline se conserva. No se realizó un nuevo push ni una corrida remota de GitHub Actions.

Comandos usados o equivalentes para reproducirlos (la ejecución específica de Vitest se invocó directamente):

```powershell
$env:FRONTEND_BACKEND_DIR = 'D:/AAAIES/PP 2/backend'
npm run typecheck:web
npm run lint:web
npm run test:web -- tests/cuenta
npm run test:web:reporte
npm run test:auth
npm run resumen:web
```

El comando específico de Cuenta aprobó los 25 casos escritos hasta ese momento; la ejecución completa
posterior incluyó y aprobó sus 28 casos definitivos, incluidos los tres de sesiones remotas.
La suite completa devuelve código 1 por los fallos anteriores; los informes se generan igualmente.

Evidencia versionable: [comparación y lista de fallos](evidencias/web-aut-04-2026-12-05/comparacion.json).
Informes locales completos: `frontend-web/.vitest/web/index.html`, `resultados.json`, `junit.xml` y `resumen.md`.
Los informes generados no se versionan; el workflow los adjunta como artifact.
