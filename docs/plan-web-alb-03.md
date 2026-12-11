# WEB-ALB-03 Álbumes de varias mascotas y recuerdos

## Alcance aprobado el 10 de diciembre de 2026
Un álbum reúne una o varias mascotas del mismo propietario autenticado. No se mezclan propietarios. Todas deben estar activas al crear; Premium es obligatorio. Después las asociaciones quedan fijas y se editan nombre/descripción. Eliminar una mascota conserva sus recuerdos. Familia y Cuidador leen con vínculo vigente; el invitado no escribe aunque tenga Premium. Free/vencido conserva consulta y eliminación propias. No se modifican native, pagos ni datos QA existentes.

## Contrato backend antes del front
POST /albumes recibe nombre obligatorio de hasta 150 puntos Unicode, descripcion opcional y mascotaIds como arreglo no vacío de UUID no nulos y sin repetidos. El propietario se obtiene de la sesión. No se impone un cupo de mascotas por álbum no acordado. Validar todas antes de escribir y guardar álbum/asociaciones en una transacción. Mezcla de cuentas: 403; vacíos/repetidos/formato inválido: 400/ERROR_VALIDACION; mascota inexistente/eliminada: 404; Free: 403/PREMIUM_REQUERIDO.

PUT /albumes/{id} recibe nombre y descripcion. No permite cambiar asociaciones. La ruta anterior POST /mascotas/{id}/albumes se conserva como entrada compatible de una mascota. Se mantiene AlbumRequestDTO para esa ruta; el contrato nuevo usa CrearAlbumRequestDTO y EditarAlbumRequestDTO.

AlbumResponseDTO incorpora mascotas: AlbumMascotaResponseDTO[] con mascotaId, nombreMascota y mascotaEliminada. Se conserva propietarioId del álbum y, temporalmente, los campos singulares existentes para los consumidores anteriores; front-web mostrará/filtrará exclusivamente por la colección completa. Todos los GET/POST/PUT devuelven la misma colección de asociaciones vigentes, incluso con mascotas eliminadas. El listado global conserva una fila por álbum y el orden del servidor. El array de mascotas tiene orden UUID textual ascendente estable.

```json
{"nombre":"Perro y gato juntos","descripcion":null,"mascotaIds":["33333333-3333-4333-8333-333333333333","55555555-5555-4555-8555-555555555555"]}
```

## Fase backend
| Tarea | Resultado verificable | Prueba |
| --- | --- | --- |
| B01 | DTO de alta con arreglo y DTO de edición sin asociación | Vacío, null, UUID inválido y duplicado devuelven 400. |
| B02 | POST global y creación transaccional | Dos mascotas propias generan un álbum y dos asociaciones. |
| B03 | Propiedad/estado/Premium antes de escrituras | ID ajeno incluso compartido, eliminado, inexistente o plan Free no guardan álbum/asociaciones ni auditoría de éxito. |
| B04 | Respuesta completa en global, por mascota, detalle, alta y edición | Ambas mascotas presentes, sin duplicar álbum ni perder metadatos. |
| B05 | Asociaciones fijas y conservación tras borrado | Editar texto no reasigna; eliminar una mascota deja la otra y el recuerdo consultables. |
| B06 | Lectura y escrituras actuales se validan para todas las asociaciones | Familia/Cuidador consultan; revocar/salir retira lectura; invitado Premium no escribe. |
| B07 | Compatibilidad de ruta anterior y orden | Alta singular sigue funcionando; global no agrega consultas por cada álbum. |
| B08 | Regresión backend y documentación | Pruebas dirigidas, integraciones PostgreSQL aisladas, selección CI y compilación aprobadas antes del front. |

## Fase front-web
| Tarea | Resultado verificable | Prueba |
| --- | --- | --- |
| F01 | Tipos nuevos, API POST global y PUT de texto | Contrato estático Java/TS y HTTP de ruta/body/Bearer. |
| F02 | useAlbums usa GET global y deja de depender de PetsController | Recuerdos cargan con cero mascotas activas; preserva orden y [] del servidor. |
| F03 | Control de ámbito, generación, cancelación y recarga única | Foco simultáneo no duplica; una lectura tardía no restaura datos tras mutar/revocar/cambiar sesión. |
| F04 | Selector múltiple de mascotas activas propias Premium | Seleccionar dos, requerir una, impedir invitadas/eliminadas y conservar selección ante rechazo. |
| F05 | Edición muestra asociaciones bloqueadas desde el álbum | Funciona sin fichas activas, sin cambiar mascotas; mantiene nombre Unicode y borrador ante 400/403/500. |
| F06 | Listado y filtro por cualquiera de las mascotas | Un álbum aparece una vez y se encuentra por perro o gato; homónimos se distinguen por UUID. |
| F07 | Permisos por propietario/vínculos, no por creador ni caché de fichas | Matriz Premium/Free/Familia/Cuidador y revocación/salida. |
| F08 | Detalle independiente con fotos y protección de respuestas tardías | URL directa, 403/404 prioritario sobre fotos concurrentes, error de red conserva datos confirmados. |
| F09 | Vacíos y etiqueta Recuerdos por mascota eliminada | No exige crear mascota cuando ya hay recuerdos; no enlaza a ficha eliminada. |
| F10 | Actualizar fixtures, contratos y regresiones de CI | Suite completa sin nuevas omisiones; verificador rechaza caso nuevo ausente. |
| F11 | HTTP real aislado y recorrido manual documentado | Crear álbum doble, borrar una mascota, recargar/nueva sesión, compartir/revocar y conservar permisos. |

## Dependencias de entrega
Backend primero. Después de verificarlo, fijar en la CI web una referencia inmutable que contenga el contrato nuevo. Si solo existe como commit local, la publicación de ambas ramas debe realizarse coordinadamente antes de exigir ejecución remota. No se publican cambios automáticamente sin autorización. El pin no se mantiene en un backend anterior para hacer pasar contratos.

## Implementación
Ramas locales: feature/albumes-multiples-mascotas (backend) y correcciones/frontend-albumes-multiples (web). Se preservan el archivo test.java y la imagen no rastreada del usuario. No hay migración de datos destructiva; album_mascota ya soporta varias relaciones. Los casos históricos con propietarios distintos no se amplían: se conservan las validaciones existentes para todas sus asociaciones.

## Cierre
Documentar versiones, comandos, resultados y límites de QA sin tokens. No confundir jsdom/HTTP simulado con servidor real ni con revisión visual. La colección completa es la fuente para nombres, filtros y asociaciones; las mascotas activas solo se usan en el alta. El listado y el detalle se revalidan al recuperar foco y cambiar permisos, sin interpretar desconexión como revocación. El defecto de refresh ante desconexiones queda fuera de este alcance.

## Estado de ejecución
Backend implementado en `0a650d7bdda2913e20f807f319ea74de4f02460c`. B01–B08 completos. No se necesitó migración. La suite de descubrimiento tiene 36 casos; la regresión backend acumulada ejecutó 1.332 casos: 1.312 aprobados y 20 omitidos de integraciones opcionales de pagos/auditoría que no se habilitaron. Cero fallos y cero errores. Las tres clases que inicialmente fallaron por preparación del entorno se repitieron con perfil ci y el nombre de base exigido, sin cambiar sus comprobaciones.

Front F01–F11 implementado: API global, selección múltiple fija, metadatos completos y permisos independientes de fichas activas, revalidación y cancelación. El recorrido manual se encuentra en `qa-web-alb-02-03.md`. HTTP real aislado: 75 respuestas esperadas. El manifiesto CI exige las regresiones nuevas; una copia de informe sin ALB-M01 fue rechazada correctamente. Se conservan las omisiones previas del front y los archivos ajenos.

El commit del backend activó el hook local preexistente y actualizó el QA habitual con respaldo y conservando el volumen. Esto ocurrió después de las pruebas aisladas. GitHub no se modificó: publicar ambas ramas coordinadamente antes de exigir la CI remota, ya que su BACKEND_REF corresponde al nuevo commit local.


## Validación final del frontend
Cierre del 11/12/2026: 819 pruebas aprobadas, 9 omisiones previas y cero fallos (65 archivos). 306/306 regresiones exigidas por CI. TypeScript, ESLint, build de producción Windows y 27 pruebas de autenticación aprobados. Evidencia sanitizada: `testing/evidencias/web-alb-02-03-2026-12-10.json`. QA visual manual pendiente de ejecutar por Esteban con el recorrido documentado.

Limpieza final: servidor Java exclusivo detenido y contenedor PostgreSQL exclusivo eliminado con verificación de su etiqueta. El QA habitual se conserva saludable.
