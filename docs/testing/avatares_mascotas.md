# Estado de implementación de avatares de mascotas

## Alcance de esta entrega

Se implementan la migración, entidad, contrato HTTP, servicio y frontend web del [plan](../plan-avatares-mascotas.md). Esteban indicó ejecutar el plan y revisar las pruebas después. Posteriormente solicitó probar casos límite del backend: se ejecutaron 135 pruebas aprobadas. Este seguimiento distingue esa verificación local de las pruebas web y la entrega todavía pendientes. No se declaran las veinte tareas cerradas por haber escrito el código.

Backend: `D:\AAAIES\PP 2`, rama `feature/avatares-mascotas`, derivada de `backend` en `054e191`. Web: `D:\AAAIES\MisMascotas-front`, rama `correcciones/frontend-mascotas`, base `0d3f5dd`. No se modifica la copia antigua de backend presente en la carpeta del frontend.

## Seguimiento de las veinte tareas

| Tarea | Estado actual | Evidencia y pendiente de cierre |
| --- | --- | --- |
| AV01 | Contrato escrito | `D:\AAAIES\PP 2\docs\avatares_mascotas_api.md`: cuerpos completos, transiciones, respuesta, errores y compatibilidad. |
| AV02 | Catálogo y recursos implementados | Ocho IDs y etiquetas en JSON backend/web; ocho SVG en `frontend-web/public/avatares`. Pendiente revisión visual y prueba de sincronización de catálogos. |
| AV03 | Migración preparada, no aplicada | `V16__avatar_mascota.sql` agrega columna nullable y CHECK. No se inició una aplicación que la ejecute ni se modificó una base real. |
| AV04 | Entidad y mapper implementados | Entidad, DTO de respuesta y mapeo incluyen avatar. Backend y consumidores Java compilan; falta arranque con DB migrada. |
| AV05 | Verificación PostgreSQL local aprobada | MigracionesPostgresIT: 23 casos aprobados, incluidos V15 a V16, conservación de fotos, reinicio y restricciones. No se migró la DB habitual. |
| AV06 | DTO implementado | Creador JSON valida presencia, claves y variantes; conserva campo heredado. Verificado con 30 casos de DTO nuevos, 2 heredados y peticiones MockMvc/PostgreSQL. |
| AV07 | Respuesta implementada | avatarId nullable se agrega a POST/PUT/GET/listado por el mapper común. Constructores antiguos Java conservados; las respuestas de imagen se ejercitaron en las pruebas HTTP locales. |
| AV08 | Servicio implementado | `ImagenMascotaService` resuelve ambos formatos antes de modificar la entidad. 41 casos nuevos HTTP/PostgreSQL aprobados; la parte visual de la matriz sigue pendiente. |
| AV09 | Permisos y auditoría integrados | Se reutiliza acceso de propietario y Premium; respuesta anterior y posterior incluyen avatar. Rechazos de acceso y Premium verificados comparando estado de datos y auditoría antes/después. |
| AV10 | Consistencia implementada | Edición y eliminación bloquean la fila. DynamicUpdate evita reescribir imagen desde cambios de otras columnas. Dos pruebas con transacciones coordinadas aprobaron: espera por bloqueo y preservación de la imagen al omitir la intención. |
| AV11 | Tipos implementados | Pet incluye avatarId; CambioImagen es unión discriminada. El formulario envía solo cambioImagen. Se ajustaron únicamente fixtures estructurales para compilar; las expectativas funcionales se adaptan después. |
| AV12 | Pospuesta con las pruebas | El lector actual de contratos solo admite escalares. Falta agregar objetos, variantes, políticas y comparación del catálogo; no se quitó ni se marcó skip ninguna comprobación existente para ocultarlo. |
| AV13 | Selector implementado | Ocho radios accesibles, preview, imagen genérica y controles Premium. Pendiente revisión visual/teclado/responsive. |
| AV14 | Formulario integrado | Selección temporal única, comparación con original y omisión si no cambia. Elegir avatar y volver a la foto original también es posible en Free. Falta validar flujos con navegador. |
| AV15 | Representación compartida implementada | PetAvatar resuelve URL, ID permitido o respaldo y maneja fallo de carga sin reintento infinito. Sus cuatro consumidores existentes reciben el cambio. |
| AV16 | Guardado integrado | Se usa la respuesta de usePets, sin persistencia paralela del selector. Ref bloquea doble envío; selección y errores permanecen al fallar. Falta verificarlo con backend real. |
| AV17 | Entrega native separada pendiente | Se respeta la separación del plan: no se modifica frontend-native en esta entrega web. Un cliente anterior conserva las imágenes gracias al contrato heredado, pero todavía no muestra el avatar elegido. |
| AV18 | Pruebas locales aprobadas y selección CI preparada | ImagenMascotaPostgresIT se agregó al grupo A; 135 casos locales aprobados en ocho clases. Falta publicar la rama y ejecutar GitHub Actions. |
| AV19 | Pendiente de contrato publicado y pruebas | La CI web todavía apunta a 054e191 y no verifica el contrato nuevo. Actualizar BACKEND_REF, sparse-checkout y lector en la etapa de pruebas, después de publicar un commit backend revisado. No apuntar CI a un SHA local inaccesible para GitHub. |
| AV20 | Seguimiento creado, QA pendiente | Este archivo registra alcance y comandos; los resultados de IM01 a IM24 siguen pendientes. No es evidencia de QA exitoso. |

## Verificaciones de compilación

- Backend: `mvnw.cmd -B -ntp -DskipTests compile` aprobó la primera implementación.
- Backend: `mvnw.cmd -B -ntp -DskipTests test-compile` aprobó código productivo y consumidores Java existentes, sin ejecutar pruebas ni iniciar Spring.
- Web: `npm run check:web` aprobado en la versión final: TypeScript estricto y ESLint sin errores.
- Web: `npm run build:windows` aprobado con los componentes y recursos definitivos.
- Inventario estático: los dos JSON del catálogo coinciden, hay ocho IDs únicos y ocho SVG con XML bien formado. Esto no verifica su apariencia ni reemplaza QA de navegador.
- En la entrega inicial no se ejecutaron pruebas por indicación del usuario. Después autorizó casos límite backend: JUnit/MockMvc/PostgreSQL y migraciones terminaron con 135 aprobadas, 0 fallos, 0 errores y 0 omitidas. Vitest y navegador web siguen pendientes.

Los tests existentes de imagen deben adaptarse a cambioImagen. Los de servicio se adaptaron al acceso con bloqueo y aprobaron sus 11 casos. La prueba real posterior complementa la compilación inicial. La suite de contratos actual requerirá AV12 antes de comparar contra el DTO nuevo; esto permanece visible, sin skips adicionales.

## Preparación para utilizarlo

1. Revisar la migración V16 en el backend correcto y aplicarla mediante Flyway al entorno elegido. El archivo solo no modifica la DB y `spring.flyway.enabled=false` no lo ejecuta.
2. Iniciar el backend nuevo contra la DB migrada. Con `ddl-auto=validate`, un esquema sin avatar_id no cumple la entidad nueva.
3. Usar la web nueva con ese backend. Un backend anterior desconoce cambioImagen: no publicar ni presentar como probado este frontend contra él.
4. Ejecutar la matriz IM01 a IM24 al retomar las pruebas; guardar versiones y resultados, incluyendo casos de Free/vencido y ediciones simultáneas.
5. Publicar backend revisado antes de fijar el nuevo SHA de referencia en la CI web y completar los gates del plan.

La migración se aplicó únicamente a PostgreSQL descartable de pruebas; no se aplicó en la DB habitual, no se publicaron ramas ni se desplegaron servicios. No se retiró el campo heredado ni se alteraron datos de mascotas existentes.

## Casos límite backend ejecutados después de la entrega inicial

Evidencia en `D:\AAAIES\PP 2\docs\testing\avatares_backend_2026-12-06.md` y su JSON de resultados. Se encontraron y corrigieron URLs con puerto mayor que 65535: se cubrieron 65535 aceptado y 65536/99999 rechazados. El rechazo conserva la imagen y los otros datos del pedido.

Se verificaron los ocho avatares, solicitudes contradictorias y tipos erróneos, null y ausencia, compatibilidad heredada, límites de URL, permisos de invitados, Premium vencido, mascotas eliminadas, exclusión en SQL, migración V15 a V16 y dos ediciones concurrentes. Se incluyeron regresiones de controller, servicio, acceso y política previa de foto. No equivale a ejecutar toda la suite backend ni las pruebas web.

PostgreSQL se ejecutó sin montar volúmenes del usuario, en un contenedor descartable exclusivo. El test usó UTC como la CI, cuentas ficticias y mocks de correo, reloj y Mercado Pago. No se verificó autenticación JWT extremo a extremo ni servicios externos. El entorno habitual no se modificó.


## Pruebas web ejecutadas

Se implementó la cobertura definida en [plan de pruebas web](plan_avatares_web.md). Resultado final: 444 aprobadas, 7 fallidas y 9 omitidas en 460 casos. Los siete fallos están confirmados como previos mediante comparación con la evidencia histórica; ninguno corresponde al bloque nuevo de imágenes. TypeScript, ESLint, 27 casos de autenticación y build web aprobaron.

AV02 tiene catálogo y SVG verificados; AV11 y AV12 tienen tipos negativos y comparación recursiva del contrato. AV13 a AV16 tienen pruebas de componentes/integración y recorridos con backend real. AV19 fija el commit backend publicado y descarga el catálogo en la CI preparada localmente; falta publicar los cambios frontend y ejecutar esa pipeline. AV17 native continúa como entrega separada.

Se verificaron las cuatro superficies, recarga, dos sesiones independientes, transiciones entre avatar/foto/genérico, teclado, viewport móvil y rechazo al perder Premium manual. La variante de QA04 con cobertura fechada quedó pendiente del último acceso manual; su preparación ficticia fue retirada, sin dejar suscripciones ni alterar credenciales. Los límites completos y la evidencia están en [resultados web](resultados_avatares_web_2026-12-06.md).
