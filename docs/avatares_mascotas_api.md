# Contrato de avatares y fotos de mascotas

## Alcance y persistencia

El propietario elige un avatar gratuito o una foto personalizada Premium. Se guardan `avatar_id varchar(64)` y `foto_perfil`, ambos nullable y mutuamente excluyentes. La migración V16 agrega la columna y la restricción. No se persiste el tipo de imagen. La elección genérica deja ambos campos null.

Catálogo versionado: `backend/src/main/resources/catalogos/avatares-mascotas.json`. IDs iniciales: `perro-miel`, `perro-manchas`, `gato-gris`, `gato-rayado`, `ave-celeste`, `ave-cresta`, `conejo-crema`, `conejo-oreja-doblada`. Todos están disponibles sin Premium y para cualquier especie. Los IDs publicados no se reutilizan ni se eliminan.

## Alta y edición

Se mantienen POST `/mascotas` y PUT `/mascotas/{id}`, con Bearer accessToken. El ID de propietario sale de la sesión. El PUT mantiene sus campos habituales; no es un PATCH. Los siguientes son cuerpos completos, igualmente utilizables en POST o PUT:

Elegir avatar:

```json
{
  "nombre": "Luna",
  "especie": "Gato",
  "raza": null,
  "fechaNacimiento": null,
  "fechaAproximada": false,
  "edadValor": null,
  "edadUnidad": null,
  "pesoActual": null,
  "notas": null,
  "cambioImagen": { "tipo": "avatar", "avatarId": "gato-gris" }
}
```

Asignar o reemplazar foto:

```json
{
  "nombre": "Luna",
  "especie": "Gato",
  "raza": null,
  "fechaNacimiento": null,
  "fechaAproximada": false,
  "edadValor": null,
  "edadUnidad": null,
  "pesoActual": null,
  "notas": null,
  "cambioImagen": { "tipo": "foto", "url": "https://ejemplo.test/luna.png" }
}
```

Quitar la elección:

```json
{
  "nombre": "Luna",
  "especie": "Gato",
  "raza": null,
  "fechaNacimiento": null,
  "fechaAproximada": false,
  "edadValor": null,
  "edadUnidad": null,
  "pesoActual": null,
  "notas": null,
  "cambioImagen": { "tipo": "quitar" }
}
```

Conservar la imagen al editar o crear sin imagen:

```json
{
  "nombre": "Luna",
  "especie": "Gato",
  "raza": null,
  "fechaNacimiento": null,
  "fechaAproximada": false,
  "edadValor": null,
  "edadUnidad": null,
  "pesoActual": null,
  "notas": null
}
```

## Reglas del cambio

| Intención | avatarId resultante | fotoPerfil resultante | Premium |
| --- | --- | --- | --- |
| Ausente | Se conserva al editar; null al crear | Se conserva al editar; null al crear | No se exige por conservar |
| avatar válido | ID solicitado | null | No |
| foto nueva | null | URL solicitada | Del propietario |
| misma foto almacenada | null | Misma URL | No |
| quitar | null | null | No |

Una URL nueva debe ser HTTP o HTTPS, tener host, puerto de hasta 65535 si se informa, y hasta 255 caracteres. El servidor no descarga la imagen. Una foto histórica conservada no se borra ni se vuelve a validar como asignación nueva. El vencimiento de Premium tampoco borra la foto: permite conservarla, quitarla o cambiar a un avatar.

Primero se valida la forma, el acceso, el catálogo y Premium; después se aplica el cambio a la entidad dentro de la transacción de la mascota. La edición y eliminación usan bloqueo de fila. Los cambios de otras columnas no reescriben las imágenes por una actualización completa de Hibernate. El resultado anterior y posterior incluye `avatarId` en la auditoría existente.

## Respuesta

POST mantiene 201. PUT, GET individual y listado mantienen 200. Se devuelve el DTO habitual más `avatarId`, siempre presente y nullable:

```json
{
  "idMascota": "11111111-1111-4111-8111-111111111111",
  "propietarioId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "nombre": "Luna",
  "especie": "Gato",
  "raza": null,
  "fechaNacimiento": null,
  "fechaAproximada": false,
  "edadValor": null,
  "edadUnidad": null,
  "fotoPerfil": null,
  "pesoActual": null,
  "notas": null,
  "creadoEn": "2026-12-06T18:00:00Z",
  "avatarId": "gato-gris"
}
```

Familia y Cuidador pueden consultar según sus permisos existentes; no pueden editar el perfil, aunque sean Premium. Una cuenta ajena conserva las reglas actuales de acceso.

## Entradas inválidas y errores

Estos son fragmentos inválidos tanto para POST como para PUT; se agregan a un cuerpo de mascota completo:

```json
{ "cambioImagen": null }
```

```json
{ "cambioImagen": { "tipo": "avatar", "avatarId": "gato-gris", "url": null } }
```

```json
{ "cambioImagen": { "tipo": "foto" } }
```

```json
{ "cambioImagen": { "tipo": "quitar" }, "fotoPerfil": null }
```

También son inválidos un tipo desconocido, ID vacío o ajeno al catálogo, valores de tipo incorrecto, campos de otra variante y `avatarId` en la raíz del pedido. Todos reciben 400/`ERROR_VALIDACION`. Una foto nueva sin Premium recibe 403/`PREMIUM_REQUERIDO`. Un 403 no dispara refresh. Se mantiene el formato `{codigo, mensaje, timestamp}`; los errores de deserialización pueden usar el mensaje genérico de JSON incompatible del manejador existente.

Un rechazo no cambia la imagen ni los otros datos del pedido y no registra un éxito de edición. Se mantienen los errores de autenticación, acceso, mascota inexistente y cuenta desactivada.

## Compatibilidad temporal

`fotoPerfil` heredado sigue admitido cuando `cambioImagen` está ausente:

| Campo heredado | Efecto |
| --- | --- |
| Ausente | Conserva foto y avatar al editar; crea sin imagen |
| null explícito | Retira solo la foto y conserva el avatar existente |
| Misma URL | Conserva sin exigir Premium |
| URL distinta | Valida URL y Premium, guarda foto y limpia avatar |

Enviar ambos formatos recibe 400, incluso si uno es null. `fotoPerfilInformada` continúa siendo interno. Los clientes nuevos solo deben escribir `cambioImagen`. No se retira todavía el contrato heredado.

## Migración y entrega

V16 se aplica mediante Flyway después de V15. Las filas previas conservan la foto y reciben avatar null. No editar migraciones históricas ni sus huellas. Las configuraciones con `spring.flyway.enabled=false` no aplican V16 por el solo hecho de tener el archivo: coordinar la migración antes de iniciar la nueva entidad con `ddl-auto=validate`.

Desplegar primero migración y backend, luego web. La compilación no aplica migraciones. Para retroceder web, mantener el backend compatible y la columna. No retroceder a un backend que desconozca avatares mientras haya filas con avatar: podría intentar asignar foto sin limpiarlo.

## Verificación backend

Se ejecutaron 135 pruebas de JSON, HTTP, PostgreSQL, migraciones, permisos y concurrencia, sin fallos ni omisiones. El alcance y los límites están en [casos límite backend](testing/avatares_backend_2026-12-06.md). Se corrigió el rechazo de puertos de URL mayores que 65535.

La migración se aplicó únicamente a bases descartables de prueba. La DB habitual, la entrega native, las pruebas web y la adopción del contrato en CI web siguen pendientes. El resultado de la pipeline remota se verifica por separado de esta evidencia local.
