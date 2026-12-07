# Permisos por mascota: implementación y verificación web

Fecha: 2026-12-07. Plan: [plan técnico](../plan-permisos-mascotas-web.md).

## Resultado

Implementadas las tareas de código y automatización del plan en frontend-web. El QA manual con backend real queda pendiente por decisión explícita de Esteban. No se modificó el backend ni frontend-native y no se creó un commit o publicación con esta entrega.

| Verificación | Resultado |
|---|---|
| Suite nueva de permisos | 86 aprobadas; cero fallidas u omitidas |
| Suite web completa | 535 aprobadas, 6 fallidas anteriores, 9 omitidas anteriores; 550 casos en 43 archivos |
| Pruebas Node de autenticación | 27 aprobadas |
| TypeScript y ESLint | Aprobados |
| Build de producción Windows | Aprobado |
| git diff --check sobre el alcance | Aprobado |
| Descubrimiento de permisos en JSON y JUnit | 86 casos en ambos |
| GitHub Actions remoto | Configuración local actualizada; ejecución remota pendiente de publicación |

La suite completa termina con código 1 por sus seis fallos anteriores. No se considera una pipeline verde ni se agregaron skips para ocultarlos. La primera línea base local se ejecutó sin FRONTEND_BACKEND_DIR y detectó adicionalmente tres diferencias de contratos del backend antiguo del worktree; el informe final utiliza el backend canónico f0503a4e41bf105a884c4205d014cad6e6132c2f.

## Código aplicado y decisiones

- features/cuidado-compartido consulta GET /cuidado-compartido/me mediante api-client y mantiene vínculos y estados en un proveedor privado identificado por usuario. No almacena permisos en JWT ni sessionStorage.
- features/permissions/permisos-mascota.ts contiene obtenerPerfilSobreMascota y calcularPermisosMascota, sin React ni HTTP. El hook solo une contextos y funciones puras. Los roles se resuelven por propietario de cada mascota, usando exclusivamente vínculos activos del invitado autenticado.
- La consulta se comparte y deduplica; se revalida al cambiar de ruta, volver al foco/visibilidad o recibir 403/404 de los módulos afectados. La propia consulta de vínculos no dispara otra revalidación por error. Un desmontaje o cambio de identidad descarta respuestas anteriores.
- Las colecciones visibles conservan identidad cuando los permisos no cambian para evitar recargas encadenadas. La revocación retira recursos del vínculo de los cuatro contextos y recarga mascotas, conservando propios y otros vínculos. Se conserva la relación conocida con el propietario para no reintroducir datos de una respuesta vieja.
- La lectura previamente confirmada continúa durante revalidación o fallo de red; las escrituras compartidas se suspenden. Los permisos de dueño se conocen sin depender de esa consulta. Los formularios clínicos mantienen borradores durante la consulta y se cierran al perder gestión de salud.
- Perfil de mascota: ambas entradas de editar, eliminar, diálogos y callbacks exigen propietario. El formulario conserva su guarda independiente, el peso de solo lectura y las reglas de imagen Free/Premium.
- Salud: dueño y Familiar gestionan eventos y recordatorios; Cuidador consulta. Los selectores de alta y las guardas antes de enviar usan la misma matriz. Una selección alterada en el DOM no concede permisos.
- Recordatorios: todos los perfiles con acceso confirman solo cuando puedeConfirmar del servidor es true; Cuidador nunca desconfirma. El ID de ocurrencia llega hasta la API y el estado reemplaza solo esa ocurrencia. Las claves de tarjetas distinguen ocurrencias de la misma serie. No se modificó el error pendiente de ordenamiento por fechaProgramada.
- Multimedia: solo dueño Premium crea/edita álbumes o agrega fotos. Dueño Free conserva eliminación de álbumes/fotos y avatares gratuitos. Premium del invitado no habilita escrituras. Un álbum sin mascota resoluble mantiene lectura autorizada por backend, sin inferir propiedad por creadoPorId.
- Un 403 no renueva autenticación ni repite la mutación. Los detalles retiran contenido que un GET rechaza con 403/404; los errores de guardado no anuncian éxito. Un 403 por otra regla no se convierte automáticamente en revocación: se consulta el vínculo.
- Las rutas, archivos de contratos y scripts de informes existentes se reutilizan. Vitest incluye tests/permisos, el resumen presenta ese módulo y el checkout de CI incluye Entity para verificar PerfilCompartido.java.

## Trazabilidad del plan

| Tarea | Estado | Evidencia principal |
|---|---|---|
| P01 | Implementada | tipos.ts; contrato.test.ts compara los cuatro records Java y el enum; tipos.ts de pruebas contiene ejemplos negativos de compilación |
| P02 | Implementada | perfil.test.ts: diez casos de resolución contextual y perfiles mixtos |
| P03 | Implementada | matriz.test.ts: ocho objetos esperados para cuatro perfiles por Free/Premium |
| P04 | Implementada | matriz, integración de confirmaciones y suites existentes de imagen/formulario de mascotas |
| P05 | Implementada | api.test.ts y rechazos.test.tsx: GET Bearer, sin body, errores y ausencia de refresh por 403 |
| P06 | Implementada | contexto.test.tsx: consumidores concurrentes, estados, reintento y StrictMode |
| P07 | Implementada | contexto y árbol privado: identidad, listeners, ruta/foco, deduplicación y ausencia de recargas por vínculos iguales |
| P08 | Implementada | hook.test.tsx: dueño independiente de vínculos, carga, error, Familiar/Cuidador |
| P09 | Implementada | integración y pantallas de mascota; prueba de formulario ajeno y suites previas de peso/imagen |
| P10 | Implementada | integración: historial/detalle por perfil y guardado real del formulario por Familiar |
| P11 | Implementada | integración: CRUD/estado por perfil, selector filtrado y rechazo de selección manipulada |
| P12 | Implementada | integración, ocurrencias.test.tsx y tres casos HTTP nuevos en recordatorios/api.test.ts |
| P13 | Implementada | integración: dueño Free/Premium, invitado Premium, álbum sin mascota y eliminación Free |
| P14 | Implementada | selectores de álbumes/recordatorios y estados vacíos; navegación global conservada |
| P15 | Implementada | arbol-privado.test.tsx y diálogos en integración: cambio de rol, revocación, borradores y colecciones |
| P16 | Implementada | rechazos HTTP reales con servidor simulado, guardado con red/500, GET 403 y confirmaciones rechazadas |
| P17 | Implementada | 86 casos nuevos sin omisiones; suites existentes actualizadas con fixtures coherentes para la nueva consulta |
| P18 | Implementada localmente | vitest.web.config.ts, resumen-pruebas-web.mjs y frontend-web.yml; conteo JSON/JUnit coincidente |
| P19 | Parcial: automatización terminada | QA01–QA06 manuales postergados por Esteban; no se presentan mocks como pruebas reales |
| P20 | Documentación y revisión local realizadas | Este informe, plan actualizado, evidencia JSON y diff revisado; cierre integral condicionado al QA postergado |

## Fallos anteriores que continúan pendientes

1. Respuesta tardía de detalle anterior que sustituye la mascota de la ruta actual.
2. Falta aviso de pérdida de acceso compartido al eliminar mascota.
3. Falta ofrecer exportación del historial antes de eliminar.
4. Fecha imposible 2026-02-30 produce una edad.
5. Fecha futura 2026-12-06 produce una edad con el reloj fijo de pruebas.
6. Una ocurrencia se ordena por el inicio de la serie en lugar de fechaProgramada.

Las nueve omisiones anteriores se conservan: ocho pruebas de respuestas incompatibles y el caso de alta pendiente de usePets postergado para después del MVP. Ninguna corresponde a permisos nuevos.

## Evidencia y reproducción

[Evidencia estructurada](evidencias/permisos-web-2026-12-07/resultado.json): resultados, casos nuevos y comparación con línea base. Informes locales completos: frontend-web/.vitest/web/resultados.json, junit.xml, index.html y resumen.md. Los logs de esta ejecución están bajo frontend-web/.vitest/permisos-*.log y no se agregan al repositorio.

Desde frontend-web en PowerShell:

```powershell
$env:FRONTEND_BACKEND_DIR = 'D:\AAAIES\PP 2\backend'
npm run check:web
npx vitest run --config vitest.web.config.ts tests/permisos
npm run test:web:reporte
npm run test:auth
npm run build:windows
```

En CI se usa el backend fijado por BACKEND_REF y el build Linux ya existente. El informe completo debe seguir mostrando los fallos anteriores hasta que se resuelvan por separado.

## QA manual pendiente y límites

QA01–QA06 del plan quedan pendientes. No se crearon cuentas, vínculos ni modificaciones de plan en este trabajo. Al retomarlo, preparar los perfiles y cuentas indicados en el plan y registrar resultados reales de autorización, confirmación del día, cambio de perfil/revocación entre sesiones, Free/Premium y cambio de cuenta.

La app no recibe notificaciones remotas en tiempo real: un permiso cambiado en otra sesión se refleja visualmente al revalidar. El backend conserva la decisión final por petición incluso antes de esa actualización de interfaz.

## Verificación del commit local aislado

Para guardar exclusivamente permisos se separaron los fragmentos compartidos con la integración anterior de avatares. El commit conserva el contrato base de la rama (`054e191ceaebcf5a7b661e65fd14457be64f6a24`); sus DTO de cuidado compartido y el enum fueron comprobados contra ese commit. El cambio de BACKEND_REF y la descarga de catálogos pertenecen a avatares y continúan pendientes junto con esa integración.

Se exportó el contenido exacto del índice a una carpeta temporal independiente, reutilizando las dependencias instaladas: las 86 pruebas nuevas de permisos, 27 de autenticación, TypeScript y ESLint aprobaron. Esta comprobación demuestra que el commit no depende de archivos de avatares sin guardar. Los resultados completos de 550 casos y la compilación registrados arriba corresponden al árbol de trabajo conjunto validado antes de separar el commit. Los cambios de distribución QA tampoco forman parte del commit.
