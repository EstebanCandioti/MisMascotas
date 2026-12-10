# Álbumes de varias mascotas del mismo dueño

## Decisión y compatibilidad
Un álbum contiene una o varias mascotas del mismo propietario. Solo el propietario con Premium puede crearlo y todas las mascotas deben estar activas. No se admiten mascotas ajenas aunque exista un vínculo Familia o Cuidador. La identidad se toma de la sesión.

La tabla `album_mascota` ya representa varias asociaciones: no hace falta una migración. Las asociaciones quedan fijas al crear. Se conserva `POST /mascotas/{id}/albumes` y los campos singulares de respuesta para consumidores anteriores. Los consumidores nuevos usan `mascotas`, nunca el campo singular para inferir la colección completa.

## Crear
`POST /albumes`, Bearer de acceso, JSON:

```json
{"nombre":"Luna y Toby","descripcion":null,"mascotaIds":["33333333-3333-4333-8333-333333333333","55555555-5555-4555-8555-555555555555"]}
```

Devuelve 201 con `AlbumResponseDTO`. `nombre` es obligatorio y admite hasta 150 puntos de código Unicode, sin truncar. `descripcion` es opcional. `mascotaIds` es obligatorio, no vacío, sin nulos ni repetidos; no se agrega un máximo arbitrario.

Las validaciones del conjunto preceden a cualquier inserción. Se bloquean las mascotas en orden UUID textual estable y se guardan álbum y asociaciones en una sola transacción. Una validación rechazada no deja un álbum parcial ni una auditoría de creación exitosa.

## Editar
`PUT /albumes/{id}`, Bearer de acceso, JSON:

```json
{"nombre":"Recuerdos juntos","descripcion":"Paseos"}
```

Devuelve 200. Requiere propietario Premium. El DTO de edición contiene solo nombre y descripción; los campos antiguos/adicionales de asociación se ignoran y no reasignan mascotas. Para cambiar la selección hay que crear otro álbum.

## Consultas y respuesta
`GET /albumes` descubre recuerdos propios y compartidos, incluso con todas sus mascotas eliminadas. No exige una ficha activa ni un UUID conocido previamente. Una fila por álbum; se conserva el orden creadoEn descendente y UUID de álbum ascendente de PostgreSQL.

`GET /albumes/{id}` y `GET /mascotas/{id}/albumes` conservan sus permisos. Todos los GET y las escrituras de álbum devuelven la misma colección:

```json
{"idAlbum":"44444444-4444-4444-8444-444444444444","nombre":"Luna y Toby","descripcion":null,"mascotaId":"33333333-3333-4333-8333-333333333333","nombreMascota":"Luna","mascotaEliminada":true,"propietarioId":"11111111-1111-4111-8111-111111111111","creadoPorId":"11111111-1111-4111-8111-111111111111","creadoEn":"2026-12-10T15:00:00Z","cantidadFotos":1,"mascotas":[{"mascotaId":"33333333-3333-4333-8333-333333333333","nombreMascota":"Luna","mascotaEliminada":true},{"mascotaId":"55555555-5555-4555-8555-555555555555","nombreMascota":"Toby","mascotaEliminada":false}]}
```

La colección `mascotas` se ordena por UUID textual ascendente. Los campos singulares mantienen su semántica compatible; no representan todas las asociaciones. Los datos históricos de varios propietarios conservan las verificaciones existentes sobre todas sus asociaciones y no se habilitan en las altas nuevas.

## Permisos y recuerdos
Eliminar una mascota no elimina el álbum, sus fotos ni su asociación. La ficha eliminada sigue devolviendo 404. Familia y Cuidador conservan lectura mientras el vínculo y ambas cuentas sigan activos; revocar o salir retira el álbum del siguiente listado y rechaza sus detalles/fotos. El Premium del invitado no otorga escritura. El propietario Free/vencido conserva lectura y eliminación propias; editar y agregar fotos requieren Premium vigente.

## Errores de alta
- 400 / ERROR_VALIDACION: nombre inválido, arreglo ausente/vacío/nulo, elemento nulo, UUID mal formado o repetido.
- 401 / NO_AUTENTICADO: sesión de acceso ausente o inválida.
- 403 / ACCESO_DENEGADO: alguna mascota pertenece a otra cuenta.
- 403 / PREMIUM_REQUERIDO: propietario sin Premium vigente.
- 404 / RECURSO_NO_ENCONTRADO: alguna mascota no existe o está eliminada.

## Pruebas y CI
`AlbumDescubrimientoPostgresIT` cubre alta múltiple, atomicidad, Unicode 150/151, asociaciones inmutables, metadatos en todas las consultas y recuerdos. `AlbumPremiumPostgresIT` y `CuidadoPermisosPostgresIT` conservan la matriz de permisos. La clase de descubrimiento ya está en el grupo B de `.github/workflows/backend-qa.yml`. La rama de implementación ejecuta pruebas sin publicar imágenes; la publicación sigue reservada a backend.

La web debe adoptar este contrato y publicar primero la referencia del backend que fije su CI. La evidencia de la ejecución aislada y el recorrido web se documentan en la rama del frontend.
