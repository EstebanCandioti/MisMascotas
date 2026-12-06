# Casos límite de imágenes de mascotas en backend

Fecha: 6 de diciembre de 2026. Rama: `feature/avatares-mascotas`. Código probado con cambios locales, todavía sin commit. Referencia de origen: `054e191`.

## Resultado

**135 pruebas ejecutadas, 0 fallos, 0 errores y 0 omitidas** en ocho clases. Evidencia extraída de Surefire, sin copiar propiedades del entorno ni secretos: [resultados y hashes](../evidencias/avatares-backend-2026-12-06.json).

| Clase | Casos aprobados |
| --- | --- |
| CambioImagenDTOTests | 30 |
| MascotaRequestDTOTests | 2 |
| MascotaServiceTests | 11 |
| AccesoMascotaServiceTests | 5 |
| MascotaControllerTests | 3 |
| ImagenMascotaPostgresIT | 41 |
| FotoPerfilPremiumPostgresIT | 20 |
| MigracionesPostgresIT | 23 |

La ejecución combinada final terminó correctamente con Maven verify y empaquetado del backend. Estos resultados cubren las clases listadas, no la suite completa de todo el backend.

## Defecto encontrado y corregido

Una foto nueva con `https://example.test:99999/foto.jpg` era aceptada y guardada con HTTP 200. `URI` admite ese número en su representación, pero no es un puerto válido para HTTP. Se agregó en `ImagenMascotaService` el rechazo de puertos mayores que 65535. Las pruebas cubren 65535 aceptado, 65536 y 99999 rechazados, tanto con intención nueva como con el campo heredado. Los rechazos conservan imagen, nombre y auditoría previos.

La primera ejecución HTTP no pudo iniciar por la zona de la JVM local `America/Buenos_Aires`, no aceptada por PostgreSQL de este contenedor. Se corrigió la preparación usando UTC, igual que la pipeline. No se contabiliza ese intento fallido de infraestructura como una prueba aprobada.

## Casos comprobados

- JSON null, arrays, escalares, tipo desconocido, campos faltantes, tipos incorrectos y claves sobrantes, incluso con null.
- Rechazo de cambioImagen junto con fotoPerfil heredado, incluso con null explícito, y rechazo de avatarId en la raíz.
- Los indicadores internos de presencia no permiten inventar una foto ni evadir Premium.
- Los ocho avatares son asignables en Free; seleccionar avatar limpia la foto, seleccionar foto Premium limpia el avatar y quitar deja ambos null.
- Free, cobertura vencida y vencimiento exacto pueden conservar la misma URL y elegir/quitar avatares. No pueden asignar una foto nueva. Un rechazo deja sin cambios todo el pedido.
- Ausencia conserva avatar y foto. Null heredado retira solo la foto y conserva el avatar; el formato heredado puede reemplazar el avatar por foto si el propietario es Premium.
- URL nueva con esquema indebido, host ausente, espacios, puerto inválido o más de 255 caracteres: 400 y conservación del estado. Una URL de 255 caracteres y un puerto 65535 son aceptados.
- Familia y Cuidador pueden leer según sus permisos, pero no cambiar ni quitar imagen aunque sean Premium. Una cuenta ajena no puede editarla. Una mascota eliminada no se reactiva al cambiar imagen.
- V15 a V16 conserva columnas y foto anteriores, inicializa avatar null y no reaplica ni borra la elección al reiniciar Flyway.
- La restricción PostgreSQL rechaza ambos campos con valor y la columna rechaza un avatar de más de 64 caracteres.
- Dos transacciones coordinadas: la segunda espera el bloqueo y una edición sin intención no restaura la imagen anterior. Dos cambios de imagen concluyen en un estado completo, sin mezcla.
- Regresión de peso clínico, permisos, auditoría y contrato previo de foto.

## Entorno aislado

PostgreSQL 17.6 en un contenedor nuevo, sin montar volúmenes del usuario y publicado solo en `127.0.0.1:35439`. DB y credenciales ficticias de CI. Flyway llegó a V16 y se verificó `ck_mascota_imagen_exclusiva`. Al terminar quedaron cero cuentas y cero mascotas de prueba en esa DB; el contenedor descartable se retira al finalizar el trabajo.

HTTP se ejercita con MockMvc y el contexto real de Spring, repositorios y PostgreSQL. Correo, reloj y Mercado Pago están sustituidos por mocks. No se prueba la emisión real de correo, Mercado Pago ni la autenticación JWT extremo a extremo. Las pruebas no conectan a la DB habitual ni usan cuentas reales.

## Repetir la selección

Levantar primero un PostgreSQL exclusivo con las credenciales ficticias de `ci/compose.yaml`, en el puerto elegido. Desde backend, en PowerShell:

```powershell
$env:SPRING_PROFILES_ACTIVE = "ci"
$env:SPRING_CONFIG_LOCATION = "file:./configuracion/application.properties,classpath:/"
$env:JAVA_TOOL_OPTIONS = "-Duser.timezone=UTC"
$env:CI_DB_URL = "jdbc:postgresql://127.0.0.1:35439/qa_notificaciones_mercado_pago"
$env:QA_COBRO_DB_URL = $env:CI_DB_URL
$env:QA_COBRO_DB_USERNAME = "qa_ci"
$env:QA_COBRO_DB_PASSWORD = "clave-ficticia-exclusiva-ci"
$env:RUN_POSTGRES_PREMIUM_IT = "true"
$env:RUN_POSTGRES_MIGRACIONES_IT = "true"
.\mvnw.cmd -B -ntp -DreuseForks=false "-Dtest=CambioImagenDTOTests,MascotaRequestDTOTests,MascotaServiceTests,AccesoMascotaServiceTests,MascotaControllerTests,ImagenMascotaPostgresIT,FotoPerfilPremiumPostgresIT,MigracionesPostgresIT" verify
```

`ImagenMascotaPostgresIT` se agregó a la selección explícita del grupo A en `.github/workflows/backend-qa.yml`; las nuevas unitarias ya entran por `*Tests`. La selección se ejecutó localmente. El estado de GitHub Actions se consulta en la ejecución asociada al commit publicado; este informe no certifica un resultado remoto.
