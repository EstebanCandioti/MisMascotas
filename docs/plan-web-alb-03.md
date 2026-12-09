# WEB-ALB-03 — Recuerdos de mascotas eliminadas

## Estado
Postergado por decisión explícita de Esteban el 8 de diciembre de 2026. Para retomarlo se debe resolver y acordar el contrato de descubrimiento de recuerdos. La propuesta de API de este documento queda pendiente de aprobación; no constituye un contrato implementado. Revisión estática del 8 de diciembre de 2026. No se implementa un acceso basado en UUID manual, almacenamiento local o reactivación de mascotas. No se modifica el backend.

## Objetivo
Llegar desde Álbumes a los recuerdos propios y compartidos después de eliminar una mascota, recargar o iniciar una sesión nueva, respetando revocaciones y la matriz de permisos vigente.

## Hallazgos comprobados en el código
1. `features/albums/use-albums.ts` construye el listado con `petsController.pets` y GET `/mascotas/{id}/albumes`. Si no hay mascotas activas, vacía los álbumes; si hay otras mascotas, solo carga los de esas mascotas. No descubre los de una mascota eliminada.
2. `components/screens/albums-view.tsx` obtiene nombres y opciones del filtro desde mascotas activas. Sin mascotas muestra «Primero agregá una mascota», que no describe correctamente el caso con recuerdos conservados.
3. `AlbumResponseDTO` y `features/albums/types.ts` contienen `mascotaId`, pero no nombre, estado de eliminación ni propietario de la mascota.
4. `components/screens/album-detail-view.tsx` conserva temporalmente una mascota ya vista en una referencia. Ese dato no sobrevive a un montaje nuevo. Con un UUID conocido puede consultar álbum y fotos, pero sin mascota no resuelve los permisos y no ofrece correctamente las acciones del propietario. `creadoPorId` no sustituye la propiedad de la mascota.
5. Los controladores del backend inspeccionado no ofrecen un listado global de álbumes ni un listado de mascotas eliminadas para este fin. Las rutas actuales de álbumes/fotos requieren un UUID previamente conocido. Cuidado compartido aporta vínculos entre usuarios, no un índice de recuerdos por mascota.
6. Los contratos `docs/albumes_premium.md` y `docs/fotos_premium.md` del backend conservan lectura y gestión autorizadas tras eliminar la mascota; ficha, salud y recordatorios continúan sin estar disponibles. El bloqueo es descubrir y describir los recuerdos desde la web.

## Propuesta de contrato — pendiente de acuerdo
Agregar GET `/albumes`, con Bearer, que liste únicamente álbumes accesibles por el usuario autenticado, incluyendo asociaciones con mascotas eliminadas. Debe aplicar los vínculos actuales y excluir acceso revocado o abandonado y álbumes eliminados. No aceptar un usuarioId para decidir la identidad.

Ampliar la respuesta de álbum usada por listado y detalle con:
- `nombreMascota`: nombre para tarjetas, filtro y detalle, sin llamar a una ficha eliminada.
- `mascotaEliminada`: booleano para distinguir recuerdos y evitar enlaces a una ficha inexistente.
- `propietarioId`: propietario real de la mascota, para reutilizar las funciones actuales de permisos. No inferirlo desde `creadoPorId`.

Mantener `mascotaId` y los campos existentes. Los nombres y nulabilidad finales deben acordarse y documentarse en el backend antes de cambiar tipos o pruebas de contrato en el front. Si el listado se pagina, acordar también forma de respuesta y recorrido de páginas.

Una alternativa sería un índice de mascotas con recuerdos que devuelva estos metadatos y sus UUID; permitiría reutilizar GET por mascota, pero mantiene múltiples solicitudes. Se recomienda el listado global de álbumes para evitar depender del listado de mascotas activas.

## Plan de frontend después del contrato
1. Cargar álbumes de forma independiente del contexto de mascotas activas. Obtener listado y metadatos del servidor en cada sesión.
2. Mostrar recuerdos en la sección Álbumes existente, con filtro que incluya mascotas eliminadas y nombre recibido; no mostrar el vacío de mascotas cuando hay recuerdos.
3. Separar metadatos de recuerdos del tipo `Pet`: no fabricar ni reactivar una mascota completa. Usar propietario y vínculos vigentes para permisos multimedia.
4. Mantener la creación limitada a mascotas activas propias con Premium. Propietario Premium puede editar álbum/cargar fotos; Free/vencido puede consultar y eliminar contenido propio; Familia/Cuidador solo leen mientras el vínculo sea vigente.
5. Revalidar el listado y el detalle al recuperar foco y después de cambios de vínculos; retirar información y acciones cuando se confirme revocación/403/404. Una respuesta anterior no debe restaurar datos ya invalidados. Un error de red no equivale a revocación.
6. Adaptar tipos, pruebas de contrato y regresiones de CI al contrato acordado. No hacer depender la nueva sesión de caché local.

## Verificación pendiente
No se ejecutó QA manual ni se modificaron cuentas, mascotas o vínculos en esta revisión. La tarea no está cerrada.

Tras resolver el contrato:
- Crear mascota, álbum y fotos con QA Premium; eliminar la mascota y encontrar recuerdos desde Álbumes sin pegar IDs.
- Repetir con recarga y una sesión nueva, sin nombres o permisos tomados de memoria previa.
- Comprobar lectura propia, Familia y Cuidador; revocar y salir del vínculo, verificando lista, detalle y visor ya abiertos y una sesión nueva.
- Comprobar propietario Premium: editar/cargar fotos; Free/vencido: leer y eliminar, sin editar/cargar. Invitados no ganan escrituras por tener Premium propio.
- Confirmar que las mascotas eliminadas no aparecen al crear álbumes nuevos y que ficha/salud no se reactivan.
- Añadir pruebas de respuesta pendiente anterior a la revocación y confirmar que no restaura recuerdos o permisos.

## Relación con WEB-ALB-02
Los cambios locales de validación de nombres permanecen intactos y sin commit. Este documento no los publica ni los modifica.
