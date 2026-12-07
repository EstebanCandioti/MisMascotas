# Plan de avatares y fotos de mascotas

Fecha: 6 de diciembre de 2026. Estado: implementación de DB, backend y web en curso. Pruebas, QA y adaptación native pendientes. Seguimiento detallado en [estado de implementación](testing/avatares_mascotas.md).

## 1 Objetivo y alcance

Permitir que cualquier propietario, Free o Premium, elija entre varios avatares predeterminados para distinguir sus mascotas. La foto personalizada continúa siendo un beneficio Premium. La elección se guarda en el servidor y se conserva al recargar, cerrar sesión o consultar desde otro dispositivo.

El trabajo principal abarca PostgreSQL, migraciones, entidad, DTO, servicio, contrato HTTP y frontend web. Se incluye una tarea de adaptación de native para que el cambio de contrato y la representación no queden inconsistentes entre clientes; su desarrollo se realiza como entrega separada del trabajo web. No se modifica native durante la implementación web.

No incluye subir archivos, almacenamiento de imágenes, álbumes, pagos ni cambios en la regla de peso. El campo de foto sigue recibiendo una URL. Se mantienen los permisos actuales: el propietario modifica la imagen; Familia y Cuidador pueden leer según los permisos existentes.

## 2 Base técnica revisada

| Capa | Base y archivos relevantes |
| --- | --- |
| Backend vigente | `D:\AAAIES\PP 2\backend`, commit `054e191ceaebcf5a7b661e65fd14457be64f6a24`. No usar como referencia la copia antigua de backend de la carpeta del frontend. |
| Persistencia | `Entity/Mascota.java`, `Repository/MascotaRepository.java`, tabla `public.mascota`. Actualmente solo existe `foto_perfil`. |
| Contrato y operaciones | `DTO/MascotaRequestDTO.java`, `DTO/MascotaResponseDTO.java`, `Service/MascotaService.java`, `Service/AccesoMascotaService.java`, `Controller/MascotaController.java`. POST y PUT ya existen. |
| Presencia del campo | `fotoPerfilInformada` es interno y distingue ausencia de null. No es un dato que deba enviar el cliente. |
| Migraciones | Flyway en `backend/src/main/resources/db/migration`. La última migración observada es V15; el esquema consolidado B9 y las migraciones anteriores no deben reescribirse. |
| Pruebas backend | `MascotaRequestDTOTests`, `MascotaServiceTests`, `MascotaControllerTests`, `FotoPerfilPremiumPostgresIT`, `MigracionesPostgresIT`. |
| Web | `D:\AAAIES\MisMascotas-front`, rama `correcciones/frontend-mascotas`, commit base `0d3f5dd8b38c86980aa503e066a5730156eb318a`. |
| Tipos y formulario | `frontend-web/features/pets/types.ts`, `api.ts`, `pet-form-dialog.tsx`, `use-pets.ts`. |
| Representación web | `features/pets/pet-presentation.tsx`: `PetAvatar` ya centraliza la imagen en Inicio, listado, detalle y listado de eventos clínicos. El respaldo actual usa emoji y color por especie. |
| CI web | `.github/workflows/frontend-web.yml` fija `BACKEND_REF`; `tests/compartido/contratos.ts` actualmente admite campos escalares, no objetos anidados. |
| Native | `frontend-native/services/api.ts`, `context/app-data-context.tsx` y `app/pets/mascota-formulario.tsx`. Actualmente el color elegido en el formulario no forma parte del payload de guardado. |

Las rutas Java de esta tabla son relativas a `backend/src/main/java/com/MisMascotas/backend`. Los nombres de archivos nuevos que siguen son propuestas de implementación, no archivos existentes.

## 3 Decisiones de arquitectura

### 3.1 Estado persistido e invariantes

Guardar únicamente `avatar_id` y `foto_perfil`, ambos nullable. No agregar `usaAvatar`, `tipoImagen` ni otro indicador persistido.

| Estado | avatarId | fotoPerfil | Presentación |
| --- | --- | --- | --- |
| Sin elección | null | null | Respaldo genérico por especie |
| Avatar | ID del catálogo | null | Avatar elegido |
| Foto | null | URL | Foto personalizada |

Nunca pueden quedar ambos campos con valor. Seleccionar una imagen reemplaza la otra; no se guarda una imagen anterior oculta. Quitar deja ambos en null. El vencimiento de Premium no borra una foto existente: permite conservarla, quitarla o reemplazarla por un avatar gratuito.

### 3.2 Intención explícita en el pedido

Agregar `cambioImagen` opcional a los cuerpos actuales de POST `/mascotas` y PUT `/mascotas/{id}`. Los demás campos y la semántica del PUT no cambian: estos ejemplos son fragmentos de un pedido completo, no una nueva API de edición parcial.

```ts
type CambioImagen =
  | { tipo: "avatar"; avatarId: string }
  | { tipo: "foto"; url: string }
  | { tipo: "quitar" };
```

| Pedido | Crear | Editar |
| --- | --- | --- |
| Sin cambioImagen ni fotoPerfil heredado | Ambos null | Conserva ambos valores actuales |
| `{ "tipo": "avatar", "avatarId": "gato-gris" }` | Guarda avatar y foto null | Guarda avatar y limpia foto |
| `{ "tipo": "foto", "url": "https://ejemplo.test/luna.png" }` | Exige Premium; guarda foto y avatar null | Si cambia la URL exige Premium; guarda foto y limpia avatar |
| `{ "tipo": "quitar" }` | Ambos null | Ambos null |

`tipo` solo describe el pedido; no se persiste. El servidor valida la intención y después aplica el cambio completo en la misma transacción. La misma URL almacenada se conserva sin exigir Premium, también con la nueva intención `foto`.

Respuesta propuesta: conservar todos los campos de `MascotaResponseDTO` y agregar `avatarId: string | null`. Devolver siempre `avatarId` y `fotoPerfil`, incluso cuando sean null. POST mantiene 201; PUT y consultas mantienen 200.

Entradas inválidas devuelven 400/`ERROR_VALIDACION`: tipo desconocido o ausente, `cambioImagen: null`, ID inexistente, datos obligatorios de la variante ausentes, campos de otra variante y combinación del pedido nuevo con el heredado. Usar el formato de error existente. Foto nueva sin Premium devuelve 403/`PREMIUM_REQUERIDO`. Mantener 401, 403 de acceso y 404 según las reglas existentes, sin renovar tokens por un 403.

Validar una URL nueva como texto no vacío, HTTP o HTTPS y máximo 255 caracteres, alineado con el límite del formulario. No descargarla desde el backend. No borrar ni revalidar como asignación nueva una URL histórica que solo se conserva.

### 3.3 Compatibilidad con clientes existentes

Mantener temporalmente el campo heredado `fotoPerfil` en el request. Traducir ambos formatos a una única operación interna; no mantener dos implementaciones de las reglas de negocio.

| fotoPerfil heredado | Regla durante la transición |
| --- | --- |
| Ausente | Conserva el estado completo al editar; crea sin imagen |
| null | Quita únicamente la foto. Si había un avatar, lo conserva |
| Misma URL almacenada | Conserva la foto sin exigir Premium |
| Otra URL | Exige Premium del propietario, guarda la foto y limpia el avatar |

Si llegan `cambioImagen` y `fotoPerfil` en el mismo pedido, rechazar con 400, aunque uno sea null. No elegir silenciosamente uno. `avatarId` es un campo de respuesta y de la variante avatar, no una segunda vía de escritura en la raíz del request.

El web nuevo utiliza exclusivamente `cambioImagen`. Se retira la escritura heredada en una tarea futura, cuando se hayan migrado los clientes; no se elimina en esta entrega.

### 3.4 Catálogo y recursos

Para el MVP, usar un catálogo pequeño y versionado, sin nueva tabla ni endpoint. Propuesta inicial: ocho opciones, dos variantes visuales para perro, gato, ave y conejo. Cualquier mascota puede elegir cualquiera; no restringir la selección por el texto libre de especie.

Crear como referencia del backend `src/main/resources/catalogos/avatares-mascotas.json`, con IDs estables y nombres en español. La web incluye los mismos IDs en su catálogo y recursos estáticos propios. Una prueba de contrato compara el conjunto completo de IDs: no se duplica sin verificación.

No almacenar nombres de archivo ni URLs del cliente en `avatar_id`. No reutilizar ni quitar IDs ya publicados; se pueden mejorar los gráficos sin cambiar el ID. La web resuelve ID a recurso desde una lista permitida, nunca concatenando directamente un ID recibido como ruta. Cada opción debe diferenciarse por dibujo o patrón además del color. No hace falta producir las ilustraciones al ejecutar las fases de DB y contrato.

Si llega un ID que una versión antigua del cliente no conoce, mostrar el respaldo sin romper la pantalla ni modificar los datos guardados. Esto permite agregar opciones en una entrega posterior. Un recurso o foto que no carga también usa respaldo, sin alterar la persistencia ni provocar reintentos de imagen infinitos.

## 4 Tareas técnicas por fases

El estado de cada tarea se registra en el seguimiento enlazado al inicio. Cada cierre requiere código o artefacto revisable y la evidencia indicada. No basta con declarar el resultado esperado. Por indicación posterior de Esteban, las pruebas se revisan después de la implementación: no se da por verificado el comportamiento por compilar.

### Fase 1 Contrato y catálogo

| ID | Tarea y entregable | Criterio de cierre medible |
| --- | --- | --- |
| AV01 | Escribir `docs/avatares_mascotas_api.md` en la rama backend con los JSON completos, la tabla de transiciones, errores y compatibilidad de este plan. | Incluye ejemplos de las tres intenciones, ausencia, null inválido y conflicto con el campo heredado, para alta y edición. Ningún ejemplo válido carga ambos valores. |
| AV02 | Definir el catálogo de ocho IDs y sus etiquetas, y el inventario de ocho recursos visuales web. | IDs únicos, no vacíos, de hasta 64 caracteres. La prueba detecta ID duplicado, etiqueta vacía y discrepancias entre catálogo y recursos. Los diseños se revisan antes de integrar el selector. |

Dependencia: acordar y fijar los IDs antes de AV03 y de guardar avatares en QA. Los nombres concretos de los ocho IDs se fijan en AV02; `gato-gris` es un ejemplo del contrato.

### Fase 2 DB y entidad

| ID | Tarea y entregable | Criterio de cierre medible |
| --- | --- | --- |
| AV03 | Agregar una nueva migración Flyway, previsiblemente `V16__avatar_mascota.sql`; verificar de nuevo la numeración al implementarla. Crear `public.mascota.avatar_id varchar(64)` nullable y la restricción `CHECK (avatar_id IS NULL OR foto_perfil IS NULL)`. | PostgreSQL acepta sin imagen, avatar solo y foto sola, y rechaza ambos valores. La migración conserva cantidad de mascotas, fotos y relaciones de las filas existentes. Ejecutarla por segunda vez mediante Flyway no reaplica cambios. |
| AV04 | Agregar `avatarId` a `Entity/Mascota.java`, con columna y longitud alineadas con la migración; incluirlo en el mapper y en todas las construcciones de `MascotaResponseDTO`. | Alta, listado y detalle devuelven el ID persistido. Hibernate arranca con `ddl-auto=validate`. Compilan los constructores y fixtures existentes tras agregar el campo. |
| AV05 | Ampliar `MigracionesPostgresIT` y verificar instalaciones vacías, actualizaciones de V15 y adopción de las bases QA conocidas. | Las tres rutas llegan al nuevo esquema sin borrar datos. El arranque de QA sobre volumen existente conserva mascotas e imágenes. No se editan V1 a V15, B9 ni sus huellas históricas. |

Ejemplo orientativo de SQL de AV03, para ejecutar únicamente mediante la migración revisada:

```sql
ALTER TABLE public.mascota
    ADD COLUMN avatar_id varchar(64),
    ADD CONSTRAINT ck_mascota_imagen_exclusiva
        CHECK (avatar_id IS NULL OR foto_perfil IS NULL);
```

`DB/mismascotas_schema.sql` es una referencia antigua y el Docker QA parte de B9 y luego migra: no reemplazar esos puntos de partida por un esquema manual parcialmente actualizado. Documentar la nueva versión en el contrato y en las instrucciones de migración. Revisar en AV05 las verificaciones que hoy esperan V15 como última versión.

### Fase 3 DTO y deserialización

| ID | Tarea y entregable | Criterio de cierre medible |
| --- | --- | --- |
| AV06 | Crear `CambioImagenDTO` con variantes cerradas avatar, foto y quitar; usar la configuración Jackson real del proyecto. Ampliar `MascotaRequestDTO` para distinguir ausencia, null y presencia simultánea del campo heredado. | Pruebas de JSON real aceptan exactamente las tres formas válidas y rechazan cada entrada inválida descrita en la sección 3. Ningún indicador interno se serializa ni puede forzarse desde el cliente. |
| AV07 | Agregar `avatarId` nullable a `MascotaResponseDTO` y actualizar pruebas de controller y snapshots/fixtures afectados. | POST, PUT, GET individual y listado entregan ambos campos públicos; las combinaciones respetan la exclusión. Los pedidos antiguos siguen pasando sus pruebas de presencia y Premium. |

Usar tipos Java cerrados o una validación equivalente que permita demostrar las mismas tres variantes; no aceptar clases Java arbitrarias indicadas por el cliente. La validación del request no debe reducirse a confiar en la unión TypeScript.

### Fase 4 Servicio permisos y consistencia

| ID | Tarea y entregable | Criterio de cierre medible |
| --- | --- | --- |
| AV08 | Centralizar la resolución y aplicación de la imagen en una función o colaborador de `MascotaService`, compartido por alta y edición. Adaptar allí el formato heredado. | Cada fila de la matriz de pruebas de la sección 5 tiene una aserción de respuesta y estado persistido. Cambiar a avatar nunca exige Premium; foto nueva sí. |
| AV09 | Validar propietario mediante `AccesoMascotaService` y Premium mediante `PremiumService`, antes de modificar la entidad. Incluir avatar y foto en la auditoría existente. | Familia y Cuidador leen la imagen pero no la cambian. El Premium de un invitado no habilita escribir. Un rechazo no modifica nombre, imagen ni otros datos del mismo pedido y no agrega un evento de éxito. |
| AV10 | Proteger las ediciones simultáneas: cargar la mascota para edición con bloqueo de fila dentro de la transacción, preservando la validación centralizada de acceso. Aplicarlo también a una edición que omite imagen para que no restaure una copia anterior. | Una prueba con dos transacciones coordinadas demuestra que una edición sin intención conserva la imagen que ya confirmó la otra; dos cambios de imagen terminan en un estado completo, nunca una mezcla. No agregar un indicador de imagen ni depender solo del bloqueo visual. |

La restricción de DB refuerza la exclusión, pero no reemplaza la validación del servicio. No se devuelve una excepción SQL genérica como respuesta esperada para un pedido inválido.

### Fase 5 Tipos y pruebas de contrato web

| ID | Tarea y entregable | Criterio de cierre medible |
| --- | --- | --- |
| AV11 | Agregar `avatarId: string | null` a `Pet`, definir `CambioImagen` y el request nuevo con `cambioImagen?`. Mantener el contrato heredado tipado solo donde se prueba su compatibilidad. Actualizar fixtures. | `typecheck:web` pasa con `exactOptionalPropertyTypes`. Ejemplos negativos verifican que foto sin URL, avatar sin ID y quitar con URL no son asignables al tipo. La aplicación no envía el campo heredado. |
| AV12 | Ampliar el lector de contratos de forma explícita para el objeto anidado y sus variantes, con pruebas del propio lector. Añadir una política expresa para el campo heredado omitido por el cliente nuevo; no ignorar campos desconocidos en general. Comparar también el catálogo. | Detecta un campo requerido eliminado, una variante nueva no soportada, cambio de tipo, null indebido e IDs desalineados. La nueva estructura no se trata como string ni se excluye de la verificación. Los tests de HTTP/Jackson del backend siguen siendo la prueba del JSON real. |

Si la representación Java elegida en AV06 requiere adaptar el lector, resolverlo dentro de AV12 antes de actualizar el gate de CI. No convertir la comprobación completa de `MascotaRequestDTO` en un skip para aceptar el nuevo contrato.

### Fase 6 Selector y representación web

| ID | Tarea y entregable | Criterio de cierre medible |
| --- | --- | --- |
| AV13 | Crear `avatar-catalog.ts` y un selector reutilizable, por ejemplo `pet-image-selector.tsx`, con ocho opciones, opción sin imagen y vista previa. Foto URL disponible solo para propietario Premium; avatar y quitar disponibles en Free. | Las ocho opciones tienen nombre accesible, selección perceptible, navegación por teclado y funcionan en pantalla angosta. No usar solo color para distinguirlas. No hace falta una nueva dependencia de formularios. |
| AV14 | Integrar el selector en `pet-form-dialog.tsx`. Mantener una única selección temporal discriminada y compararla con la imagen original al guardar. | Si no cambia la imagen se omite `cambioImagen`; elegir avatar emite solo esa intención, elegir foto emite foto y quitar emite quitar. Cancelar o una selección intermedia no modifica el contexto ni envía peticiones. Elegir algo y volver al original vuelve a omitir la intención. |
| AV15 | Actualizar `PetAvatar` para resolver foto, avatar permitido o respaldo. Reutilizarlo en Inicio, listado, detalle y listado de eventos clínicos. | La misma mascota muestra la misma elección en las cuatro superficies y en sus tamaños actuales. URL rota, ID desconocido y recurso fallido muestran respaldo. No agregar selectores ni imágenes nuevas a módulos que hoy solo muestran el nombre. |
| AV16 | Conservar `usePets` como fuente compartida; consumir la respuesta de alta/edición del servidor y actualizar el detalle. Mostrar error sin cerrar el formulario ni anunciar éxito. Bloquear el selector y evitar envíos duplicados mientras guarda. | Guardar actualiza las cuatro superficies al navegar y una recarga recupera lo persistido. Un 403 por Premium vencido mantiene la selección para corregirla y deja la imagen previa en el resto de la app. Un 500 permite reintentar sin pérdida ni éxito falso. |

No persistir `tipo` ni una copia de la elección en localStorage/sessionStorage. El estado temporal de React sí es necesario para la vista previa y la cancelación. Si el resultado confirmado coincide con la imagen inicial, la edición de otros campos no debe tocar la imagen. El bloqueo de peso ya implementado debe seguir pasando sus pruebas.

### Fase 7 Compatibilidad y adaptación de native

| ID | Tarea y entregable | Criterio de cierre medible |
| --- | --- | --- |
| AV17 | Entrega separada: adaptar `MascotaResponse`, el mapper de `app-data-context` y el componente visual compartido de native para interpretar `avatarId`. Sustituir la elección de color local por el catálogo persistido y usar `cambioImagen` al guardar. | Elegir en web, consultar en native y volver a web conserva el mismo ID; una elección guardada en native aparece en web. Cancelar no guarda y una edición sin cambios omite la intención. Hasta publicar esa entrega, el cliente anterior puede editar otros datos sin borrar avatar ni foto gracias al contrato heredado. |

Antes de escribir código native, leer las instrucciones de `frontend-native/AGENTS.md` y la documentación de su versión Expo. La equivalencia visual nativa requiere recursos compatibles con su renderizador; no asumir que una ruta pública de la web sirve dentro del bundle móvil. No se afirma soporte visual de avatares en native hasta completar AV17.

### Fase 8 CI documentación y entrega

| ID | Tarea y entregable | Criterio de cierre medible |
| --- | --- | --- |
| AV18 | Backend: agregar pruebas de DB/HTTP, por ejemplo `ImagenMascotaPostgresIT`, a la selección explícita de `.github/workflows/backend-qa.yml`, junto con las unitarias `*Tests`. | La ejecución crea PostgreSQL temporal, habilita las variables necesarias y reporta casos ejecutados, sin omitir las nuevas IT. Publica los informes Surefire; no requiere correo ni Mercado Pago real. |
| AV19 | Web: actualizar `BACKEND_REF` al commit backend que incluya contrato y catálogo; ampliar sparse-checkout para descargar el catálogo. Ejecutar tipos, lint, pruebas y build con el contrato fijado. | Contratos y catálogo se verifican contra el nuevo SHA. Se conservan informes y fallos previos; no usar continue-on-error ni cambiar skips para simular aprobación. Una ejecución manual permite verificar la rama de correcciones con el workflow actual. |
| AV20 | Registrar evidencia y secuencia de despliegue en `docs/testing/avatares_mascotas.md`. Realizar QA con propietario Free, propietario Premium, cobertura vencida, invitado y cuenta ajena. | Se guarda una matriz con caso, resultado, versión de backend/web y evidencia de Network + GET posterior. Se verifican ocho opciones, las cuatro superficies y el cambio entre dispositivos. AV17 tiene su propia evidencia si se publica native. |

Orden de dependencias: AV01–02 → AV03–05 → AV06–10 → AV11–12 → AV13–16 → AV18–20. Las pruebas se agregan junto con cada fase, no al final. AV17 depende del contrato estable y se entrega aparte. La preparación de recursos puede avanzar después de AV02 sin esperar el servicio.

## 5 Matriz mínima de comportamiento

Cada fila es un escenario obligatorio; las filas con varios perfiles o formatos se parametrizan, no se cuentan como una sola combinación probada.

| Caso | Situación o acción | Resultado esperado |
| --- | --- | --- |
| IM01 | Alta sin imagen o con quitar | 201; ambos campos null |
| IM02 | Free, Premium y vencido crean o eligen un avatar válido | Éxito; ID elegido y foto null |
| IM03 | Mascota con foto pasa a avatar en Free o vencido | Éxito; foto retirada y avatar guardado |
| IM04 | Mascota con avatar recibe otra elección o quitar | Nuevo avatar o ambos null; sin Premium |
| IM05 | Premium asigna foto desde avatar, foto o sin imagen | Éxito; URL y avatar null |
| IM06 | Free/vencido intenta una foto nueva desde los tres estados | 403/`PREMIUM_REQUERIDO`; todo el pedido conserva estado previo |
| IM07 | Free/vencido conserva exactamente la misma URL | Éxito; no exige Premium ni borra la foto |
| IM08 | Editar nombre sin intención, desde cada estado | Conserva la imagen tanto con el contrato nuevo como con un pedido heredado |
| IM09 | Quitar foto/avatar sin Premium | Ambos null mediante intención quitar; POST quitar también es válido |
| IM10 | ID desconocido, vacío o fuera de límite | 400; no guarda otros cambios |
| IM11 | Tipo ausente/desconocido, null o forma contradictoria | 400; no modifica datos |
| IM12 | Foto nueva vacía, URL inválida, esquema no admitido o más de 255 caracteres | 400; conserva imagen anterior |
| IM13 | Pedido combina cambioImagen y fotoPerfil, incluyendo null | 400; ningún formato tiene prioridad |
| IM14 | Formato heredado: ausencia/null/misma URL/otra URL | Mantiene la tabla de compatibilidad, incluido null sobre un avatar existente |
| IM15 | Familia/Cuidador leen e intentan escribir; cuenta ajena intenta acceder | Lectura solo si corresponde; escritura denegada y sin cambios, aunque el invitado sea Premium |
| IM16 | Elegir, cancelar; o elegir y volver a la imagen original | Cancelar no guarda; volver al original omite cambioImagen |
| IM17 | Premium vence entre abrir formulario y guardar foto | 403, sin borrar avatar/foto previa; permite elegir un avatar y reintentar |
| IM18 | Error 500 y doble clic con petición pendiente | Sin éxito falso, datos conservados y un solo envío en curso |
| IM19 | Guardar, navegar por cuatro superficies, recargar y consultar desde otra sesión | Misma elección persistida; no depende del estado local del primer navegador |
| IM20 | Dos escrituras concurrentes y escritura que omite imagen | Estados completos; omitir imagen no restaura una anterior; DB jamás admite ambos campos cargados |
| IM21 | Foto rota, ID no reconocido o recurso de avatar fallido | Respaldo visible sin modificar el servidor y sin bucle de carga |
| IM22 | Migración con mascotas previas con/sin foto | Cantidad, relaciones y fotos conservadas; avatar null en filas anteriores |
| IM23 | Intento SQL directo con foto y avatar simultáneos | PostgreSQL rechaza por la restricción |
| IM24 | Perfil se queda sin Premium después de guardar foto | La foto permanece visible y se puede quitar o sustituir por avatar |

## 6 Comandos y evidencia de verificación

Los siguientes comandos son objetivos de ejecución para la implementación futura, no resultados obtenidos por este plan.

Backend, desde `D:\AAAIES\PP 2\backend`, usando Java 21 y la configuración CI del proyecto:

```powershell
.\mvnw.cmd -B -ntp "-Dtest=MascotaRequestDTOTests,MascotaServiceTests,MascotaControllerTests" test
```

La verificación con PostgreSQL debe reproducir `.github/workflows/backend-qa.yml`: preparar la configuración empaquetada, levantar `ci/compose.yaml` aislado y ejecutar las IT indicadas. `ImagenMascotaPostgresIT` es el nombre propuesto, todavía no existe:

```powershell
# Con PostgreSQL CI preparado y las variables del workflow configuradas.
$env:RUN_POSTGRES_PREMIUM_IT = "true"
$env:RUN_POSTGRES_MIGRACIONES_IT = "true"
.\mvnw.cmd -B -ntp -DreuseForks=false "-Dtest=FotoPerfilPremiumPostgresIT,ImagenMascotaPostgresIT,MigracionesPostgresIT" verify
```

No apuntar estas IT a la DB de desarrollo con cuentas reales: preparan y limpian datos de prueba. La configuración/URL/credenciales temporales se toman del workflow; los comandos de ejemplo no sustituyen esa preparación.

Web, desde `D:\AAAIES\MisMascotas-front\frontend-web`:

```powershell
$env:FRONTEND_BACKEND_DIR = "D:\AAAIES\PP 2\backend"
npm run check:web
npx vitest run --config vitest.web.config.ts tests/mascotas
npm run test:web:reporte
npm run test:auth
npm run build:windows
```

La suite de mascotas ya contiene fallos ajenos a esta iniciativa; registrar una línea base antes de AV11 y compararla al cerrar. Las pruebas nuevas de imágenes deben aprobar, no debe aparecer ninguna regresión y los fallos previos permanecen visibles. Eso no equivale a afirmar que la pipeline completa está verde. Guardar los informes en el formato habitual de CI, con versiones y recuentos de ejecutadas, fallidas y omitidas.

## 7 Entregas y despliegue

1. Crear una rama backend de la funcionalidad desde `backend`; mantener el trabajo web en una rama derivada de `frontend`. Este plan se guarda en la rama de correcciones actual sin mezclar código backend antiguo.
2. Entregar contrato, catálogo, migración, entidad y servicio compatibles con clientes antiguos. Verificar migración sobre copia QA y las IT antes de habilitar la UI nueva.
3. Desplegar migración y backend compatible. Confirmar la nueva columna, su restricción y el contrato mediante GET/POST/PUT de QA.
4. Fijar ese SHA en CI web y publicar la UI cuando sus pruebas de imágenes y build aprueben. No publicar el frontend nuevo contra un backend anterior: podría ignorar cambioImagen y anunciar un guardado que no hizo.
5. Publicar la adaptación native de AV17 como entrega independiente. Mantener compatibilidad heredada hasta verificar los clientes utilizados.

Para retroceder la UI, conservar la columna y la versión de backend que conoce avatares. Un backend anterior puede seguir escribiendo foto sin limpiar avatar y chocar con la restricción: no tratar su rollback como automáticamente compatible. Si hace falta revertirlo, preparar una migración correctiva y una decisión explícita sobre los datos; no eliminar la columna ni los avatares durante una reversión improvisada.

## 8 Cierre de la implementación

- AV01 a AV16 y AV18 a AV20 tienen evidencia; AV17 se registra y cierra separadamente antes de declarar soporte de avatares en native.
- Free y vencido pueden elegir cualquiera de los ocho avatares. Asignar una foto nueva exige Premium del propietario.
- DB, JSON devuelto e interfaz cumplen exclusión mutua, sin un tercer indicador persistido.
- Alta, edición, consulta, cancelación, errores y concurrencia cumplen la matriz IM01 a IM24.
- La elección se conserva entre sesiones y dispositivos; se muestra en todas las superficies web que hoy usan PetAvatar.
- El contrato heredado conserva sus reglas y las imágenes existentes sobreviven a la migración y al vencimiento de Premium.
- CI verifica la estructura nueva y el catálogo contra el commit backend correcto. Se reportan los fallos previos sin ocultarlos.
- No se consideran ejecutadas la migración ni las pruebas por el solo hecho de tener este plan escrito.
