# WEB-ALB-03 — Descubrimiento de recuerdos

## Objetivo y alcance

Permitir que la web encuentre los álbumes propios y compartidos sin depender de la lista de mascotas activas ni de UUID conservados en el cliente. El borrado de una mascota es lógico: su nombre, propietario y relaciones siguen almacenados y se consultan para describir los recuerdos.

Este cambio implementa el soporte del backend. WEB-ALB-03 no queda cerrado en la web hasta que se adapte su listado, filtro, detalle y manejo de permisos. No se reactiva ninguna mascota.

## Listado global

```http
GET /albumes
Authorization: Bearer <accessToken>
```

- Sin cuerpo ni parámetros obligatorios. La identidad procede del usuario autenticado; un parámetro `usuarioId` no permite seleccionar otra identidad.
- `200 OK`: arreglo de `AlbumResponseDTO`, sin paginación. Si no hay álbumes accesibles devuelve `[]`.
- Orden: `creadoEn` descendente; empate por UUID de álbum ascendente según PostgreSQL.
- `401 / NO_AUTENTICADO`: sin sesión válida, token de preautenticación o cuenta inactiva. Se conserva el manejo global de errores.
- La consulta es de solo lectura y no genera auditoría de escritura.

## Respuesta de álbum

Se conservan todos los campos anteriores y se agregan `nombreMascota`, `mascotaEliminada` y `propietarioId` al DTO común. Esto alcanza al listado global, listado por mascota, detalle, alta y edición.

```json
{
  "idAlbum": "11111111-1111-4111-8111-111111111111",
  "nombre": "Recuerdos de Luna",
  "descripcion": null,
  "mascotaId": "22222222-2222-4222-8222-222222222222",
  "creadoPorId": "33333333-3333-4333-8333-333333333333",
  "creadoEn": "2026-12-10T12:00:00Z",
  "cantidadFotos": 2,
  "nombreMascota": "Luna María 🐾",
  "mascotaEliminada": true,
  "propietarioId": "33333333-3333-4333-8333-333333333333"
}
```

| Campo nuevo | Tipo público | Uso |
| --- | --- | --- |
| `nombreMascota` | string, no nulo | Nombre actual almacenado de la mascota asociada. No es una copia histórica. |
| `mascotaEliminada` | boolean | Indica si tiene `fechaEliminacion`; permite evitar enlaces a la ficha eliminada. |
| `propietarioId` | UUID, no nulo | Propietario real de la mascota. No se infiere de `creadoPorId`. |

Los metadatos describen siempre al `mascotaId` de esa respuesta. En álbumes históricos con varias asociaciones, el listado global y el detalle conservan la elección por el menor UUID usando el comparador de UUID de Java. El listado por mascota conserva el UUID solicitado y describe esa mascota, como antes. No se habilita la creación de álbumes con varias mascotas.

Un álbum sin asociaciones vigentes no aparece en el listado y conserva `404` en el detalle. La variante interna utilizada por auditoría mantiene su comportamiento anterior sin asociación; no es una ruta pública.

## Autorización y exclusiones

- Se incluyen álbumes no eliminados con asociaciones vigentes, aunque sus mascotas estén eliminadas.
- Se comprueba el acceso a **todas** las asociaciones vigentes. Una asociación con mascota ajena no se ignora por estar esa mascota eliminada.
- El propietario tiene lectura propia. Familia y Cuidador requieren vínculo activo y ambas cuentas activas. El plan del invitado no concede ni restringe esta lectura.
- Revocar o abandonar un vínculo retira sus álbumes del siguiente listado y mantiene el rechazo del detalle/fotos. Si un actor también conserva otra vía legítima de acceso, esa vía se evalúa normalmente.
- Se excluyen álbumes eliminados, asociaciones eliminadas y álbumes sin asociaciones vigentes. Cada álbum aparece una sola vez.
- `cantidadFotos` cuenta solo las fotos activas; un álbum sin fotos devuelve cero.

El filtrado se realiza en PostgreSQL con la misma regla de acceso multimedia existente. Se cargan las asociaciones, álbumes y propietarios en una consulta, y los conteos de fotos en otra para todos los UUID obtenidos. La consulta vacía no ejecuta el conteo. No se carga todo el catálogo para filtrarlo en memoria ni se hacen consultas por cada álbum.

El detalle y las escrituras conservan sus validaciones actuales en `AccesoMascotaService`. El listado no concede una autorización duradera: las siguientes operaciones vuelven a validarse.

## Reglas de gestión conservadas

- Crear un álbum requiere mascota activa propia y Premium.
- Editar álbumes y cargar fotos exige propiedad y Premium, incluso después de eliminar la mascota.
- El propietario Free/vencido conserva lectura y eliminación de álbumes/fotos.
- Familia y Cuidador conservan solo lectura mientras tengan acceso vigente.
- La ficha de mascota, el historial clínico y los recordatorios eliminados siguen fuera de esta excepción multimedia.
- Sin cambios en entidades, Flyway, JWT, pagos, Premium, URLs de fotos ni almacenamiento.

## Pruebas y repetición

`AlbumDescubrimientoPostgresIT` utiliza HTTP con MockMvc, repositorios y PostgreSQL 17.6 real. Se incluye en el grupo B de CI bajo `RUN_POSTGRES_PREMIUM_IT=true`. El caso de nueva sesión realiza login y verificación 2FA mediante HTTP; el código se obtiene de los datos exclusivos de la prueba, con el correo simulado. Las demás identidades se preparan con Spring Security Test, salvo los casos del filtro que utilizan JWT reales generados por el servicio de la aplicación.

Casos: descubrimiento antes/después del borrado, coherencia de metadatos, nueva sesión, propietario distinto del creador, lectura Free/Premium invitada, revocación y salida por ambos perfiles, cuentas inactivas, aislamiento de identidad, preautenticación rechazada, exclusiones, conteos, múltiples asociaciones, orden y cantidad de consultas. Los snapshots de filas y auditoría comprueban ausencia de escrituras por lectura.

La regresión conserva `AlbumPremiumPostgresIT`, `CuidadoPermisosPostgresIT` y `AccesoMascotaServiceTests`, además de la selección completa de CI. No se debilitan ni se omiten pruebas existentes.

Para Postman se amplía `postman/MisMascotas ALB-01 y ALB-03.postman_collection.json`, versión 2.0.0. Usar `MisMascotas Local`, cuatro cuentas exclusivas y los tokens indicados en su descripción. Ejecutar en orden: la colección crea sus propios recursos, elimina la mascota, descubre recuerdos, revoca el vínculo Familia indicado y elimina sus fotos/álbum. No usar vínculos reales. Para repetir con una sesión nueva, obtener otro access token mediante login/2FA y repetir el listado global antes de la limpieza final.

## Adopción por el frontend

Cambiar la lectura basada en mascotas activas por `GET /albumes`, usar los tres metadatos y conservar la creación limitada a mascotas activas. Adaptar el tipo `Album` y las pruebas de contrato, adoptando deliberadamente el nuevo commit de backend en su CI. Este trabajo no modifica la interfaz web ni su referencia de backend.

## Resultado de verificación

- HTTP/PostgreSQL real: aprobados los casos de descubrimiento, coherencia de metadatos, sesiones nuevas con login/2FA, permisos, revocación y salida, cuentas inactivas, exclusiones, conteos, varias asociaciones y orden.
- Ausencia de escrituras: snapshots de filas y auditoría iguales antes/después de las lecturas.
- Consultas: verificado el conteo de dos sentencias para relaciones y cantidades con varios álbumes, sin consultas por álbum.
- Regresión: selección completa de CI aprobada, incluidas las unitarias y las integraciones existentes, sin fallos ni omisiones. Se amplió la comprobación de lectura de AlbumPremiumPostgresIT al listado global para Free, vigente y vencido.
- CI: nueva clase incluida en el grupo B; configuración empaquetada y sintaxis de colección verificadas.
- Postman/Newman: colección completa aprobada contra `mismascotas-qa` actualizado automáticamente. Registro y 2FA reales con Mailpit para propietario, Familia, Cuidador y cuenta ajena exclusivos; preparación de invitaciones por API. Verificados descubrimiento tras borrado, metadatos, autenticación, lectura propia/compartida, revocación, gestión Premium, conteos y exclusión tras eliminar el álbum. Cuentas y datos exclusivos retirados al terminar; sin modificar cuentas QA existentes. Evidencia: `tmp/web_alb03/postman_resultado.json`.

Se corrigieron durante la preparación la zona horaria local para PostgreSQL (UTC como CI), una importación ambigua del test, el servletPath de MockMvc para autenticación y la comparación de precisión temporal Java/PostgreSQL. No se alteraron contratos de negocio para acomodar las pruebas.

Evidencia de esta ejecución fuera del repositorio: `tmp/web_alb03/evidencia_regresion.json` y `regresion.log`, dentro del workspace del chat. Los informes de resultados no incluyen tokens ni contraseñas. No se ejecutó una prueba de interfaz web.


## Álbumes de varias mascotas del mismo propietario

Contrato incorporado el 10/12/2026. `POST /albumes` recibe `nombre`, `descripcion` opcional y `mascotaIds`, un arreglo no vacío de UUID no nulos, sin repetidos. Cada mascota debe estar activa y pertenecer al actor autenticado; ser Familia o Cuidador no permite crear álbumes ajenos. El actor debe tener Premium. No hay un límite adicional de cantidad de mascotas por álbum acordado en esta versión.

Se validan todas las mascotas antes de insertar. La transacción bloquea las filas en orden estable de UUID para coordinarse con la edición/baja y evitar orden inverso entre solicitudes. Un fallo devuelve el error existente y revierte álbum, asociaciones y auditoría de éxito. No se crean asociaciones parciales. La tabla album_mascota ya admite varias relaciones; no se requiere migración.

```json
{"nombre":"Luna y Sol","descripcion":"Juntos","mascotaIds":["33333333-3333-4333-8333-333333333333","55555555-5555-4555-8555-555555555555"]}
```

`AlbumResponseDTO` agrega `mascotas`, arreglo de objetos `{mascotaId, nombreMascota, mascotaEliminada}`. Incluye todas las asociaciones vigentes y conserva las mascotas eliminadas como recuerdos. Los elementos se ordenan por UUID textual ascendente. El listado global devuelve cada álbum una vez y conserva el orden fecha/UUID de PostgreSQL, sin consultas adicionales por álbum.

Se conservan temporalmente los campos singulares y el endpoint `POST /mascotas/{id}/albumes` para consumidores anteriores. El front-web nuevo utiliza la colección completa; los campos singulares no describen todas las asociaciones. No se habilitan álbumes de propietarios distintos. Las validaciones históricas de lectura/escritura para todas las asociaciones siguen activas.

`PUT /albumes/{id}` edita exclusivamente `nombre` y `descripcion`; campos de asociación enviados por clientes anteriores o un campo mascotaIds no cambian las asociaciones. El cliente debe representar las mascotas como solo lectura al editar. Eliminar una mascota después de crear conserva el álbum y las demás asociaciones. Agregar fotos/editar requiere propietario Premium; eliminar contenido propio no requiere Premium. Familia/Cuidador conservan solo lectura mientras exista el vínculo.

Pruebas nuevas en AlbumDescubrimientoPostgresIT: creación múltiple, colección completa y desaparición de ficha conservando recuerdos, seis variantes de colección inválida, seis rechazos atómicos por mascota/actor y edición con asociaciones fijas e invitados Premium sin escritura. La clase ya pertenece al grupo B de CI.
