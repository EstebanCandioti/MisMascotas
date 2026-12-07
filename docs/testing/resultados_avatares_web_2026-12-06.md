# Resultados web de avatares y fotos de mascotas

Fecha: 6 de diciembre de 2026. Backend publicado y QA local: `f0503a4e41bf105a884c4205d014cad6e6132c2f`, Flyway 16. Frontend: rama `correcciones/frontend-mascotas`, base `0d3f5dd`, con cambios locales sin commit.

## Resultado automatizado

- TypeScript estricto y ESLint: aprobados mediante `npm run check:web`. Incluye ejemplos negativos `@ts-expect-error` de tipos, null, campos obligatorios, exclusión y ausencia.
- Vitest web: **444 aprobadas, 7 fallidas y 9 omitidas**, 460 casos en 33 archivos.
- Autenticación existente: **27 aprobadas**, sin fallos, mediante `npm run test:auth`.
- Empaquetado: `npm run build:windows` aprobado.
- La pipeline web fija backend f0503a4 y descarga su catálogo además de DTO y excepciones. El cambio de workflow está preparado localmente; todavía no se publicó ni ejecutó esa versión en GitHub.

Los siete fallos actuales son un subconjunto de los once registrados en la evidencia histórica del 5 de diciembre. No aparecen fallos nuevos de esta integración. Las nueve omisiones son las ocho respuestas incompatibles pospuestas y el caso usePets pospuesto por Esteban; no se agregaron skips para aprobar avatares.

Evidencia: [recuentos, casos y hashes](evidencias/avatares-web-2026-12-06/resultado.json). Los informes HTML, JSON completo y JUnit están en `frontend-web/.vitest/web`; pueden consultarse con `npm run reporte:web:ver` desde frontend-web. Los casos con fetch simulado prueban el cliente, no la persistencia real.

## Fallos previos que siguen visibles

| Área | Fallo |
| --- | --- |
| Mascotas | Una mascota compartida todavía ofrece editar/eliminar como propietario. |
| Detalle | Una respuesta tardía de otra ruta sustituye el detalle actual. |
| Eliminación | No advierte que los cuidadores perderán acceso. |
| Eliminación | No ofrece exportar el historial antes de eliminar. |
| Edad | La fecha inexistente 2026-02-30 produce una edad. |
| Edad | La fecha futura 2026-12-06 produce una edad con el reloj fijo del test. |
| Recordatorios | Ordena una ocurrencia por el inicio histórico de la serie en lugar de fechaProgramada. |

Estos fallos no se corrigieron ni se ocultaron en esta tarea. Por ellos, la suite completa y el gate de CI todavía terminan con error, aunque las pruebas de imagen aprueban.

## Cobertura de las comprobaciones definidas

| Casos del plan | Evidencia |
| --- | --- |
| EST01 a EST03 | Comparación de Pet y PetRequest con los records Java; ejemplos de compilación positivos y negativos en tipos-imagen.ts. |
| EST04 | Lector con objetos anidados reales del campo, políticas explícitas y 10 pruebas propias de incompatibilidades. No deduce el switch Java ni sustituye las 135 pruebas backend. |
| EST05 | 16 pruebas de catálogo, etiquetas, recursos SVG y resolución segura de IDs desconocidos. La cantidad se compara contra backend, no se congela permanentemente. |
| EST06 | BACKEND_REF actualizado al SHA publicado y sparse-checkout ampliado para catálogo. |
| FOR01 a FOR14 | Formulario con 65 casos aprobados, incluidos 26 casos del selector nuevo. Se conservaron las regresiones de peso y se adaptó la expectativa heredada de foto a intención. |
| VIS01 a VIS06 | Siete casos nuevos de imagen conocida/desconocida, error de carga y recuperación con otra imagen; los dos fallos de edad permanecen fuera de ese bloque. |
| API01 a API04 | Cuerpo JSON, Bearer, POST/PUT, ausencia, intención y compatibilidad con fotoPerfil null. Un 403 no provoca refresh ni reenvío automático. |
| ESTADO01 a ESTADO04 | Actualización por ID y respuesta confirmada; rechazos sin modificar contexto; seis casos integran formulario, cliente HTTP y usePets reales con servidor simulado. La selección no se duplica en localStorage/sessionStorage. |
| QA01 | Ejecutado en navegador: misma imagen cargada en detalle, Inicio, listado y listado de eventos. |
| QA02 | Ejecutado: recarga y segundo login con 2FA; la segunda sesión recupera el avatar. Un cambio desde ella aparece en la primera al recargar. |
| QA03 | Ejecutado en QA real: avatar a foto URL, foto a avatar y quitar; se verificó respaldo genérico y representación confirmada. |
| QA04 | Pérdida de Premium manual ya verificada: rechazo, diálogo abierto, foto confirmada conservada y recuperación con avatar. La variante con cobertura fechada no se completó por falta del último acceso manual y no se contabiliza como aprobada. El vencimiento fechado del servidor sí está cubierto por las pruebas backend previas. |
| QA05 | Ejecutado: flechas entre radios, foco, selección y viewport 390 por 844; dos columnas, textos legibles y acceso a guardar mediante scroll. Se restableció el tamaño original. |

## Recorridos de navegador y preparación QA

Se utilizó una cuenta descartable registrada por Esteban y una mascota nueva llamada `QA Avatar Web`, ID `bee6a7b6-f597-4811-8bed-9c3909be35dd`. No se modificaron las mascotas de otras cuentas ni las credenciales. Las imágenes personalizadas se probaron con URLs de recursos locales para evitar depender de un servicio externo.

La primera tanda usó Premium manual solo en esa cuenta; se devolvió a Free y se verificaron cero suscripciones al terminar. Se comprobó la existencia de dos sesiones activas independientes sin leer ni guardar sus tokens. La cobertura fechada posterior usa registros QA temporales, sin ID de Mercado Pago ni recargo programado; se retiraron al quedar pendiente el acceso manual. Se verificó que la cuenta vuelve a tener es_premium=false y cero suscripciones; se conservaron la mascota y las sesiones.

No se inyectó un 500 en el backend habitual: el comportamiento de 500/red se cubre con respuestas controladas en las pruebas integradas del cliente. No se repitieron aquí los tests backend de concurrencia ni las 135 pruebas ya documentadas. Las acciones manuales de registro, login y 2FA las hizo Esteban; las demás interacciones se verificaron mediante Browser Use.

## Cambios de soporte de pruebas

El único fallo de la primera tanda fue infraestructura de teclado: jsdom no expone CSS.escape y user-event lo necesita para recorrer radios. Se agregó un polyfill solo en la preparación de pruebas; el componente productivo no se cambió para que aprobara. La ejecución completa posterior aprobó todos los casos del formulario.

Las reglas especiales del lector de contratos para el DTO delegado están declaradas expresamente. La lectura estática comprueba campos, tipos, null y presencia, pero no afirma inferir todas las validaciones de un creador JSON. Ese límite se complementa con TypeScript negativo y las pruebas reales del DTO backend.

## Límites y publicación

No se declara la pipeline completa verde: conserva siete fallos previos. Las pruebas de native siguen fuera de esta entrega separada. No se realizó commit ni push del frontend como parte de ejecutar estas pruebas.
