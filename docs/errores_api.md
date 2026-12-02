# Respuestas de error de entrada

## Alcance

API-01 a API-04, implementadas el 1 de diciembre de 2026. El cambio está en `GlobalExceptionHandler`: los errores de formato se rechazan durante la lectura y conversión de la petición, antes de ejecutar el método del controller y sus servicios. No modifica reglas del negocio, permisos, repositories ni el esquema de la base.

## Contrato

Las respuestas conservan `ErrorResponse`, con exactamente `codigo`, `mensaje` y `timestamp` (instante ISO 8601).

| Caso | HTTP / código | Mensaje general |
| --- | --- | --- |
| UUID incorrecto en ruta o query | 400 / ERROR_VALIDACION | `<parametro>: El identificador debe ser un UUID valido` |
| Otro tipo incorrecto en ruta o query | 400 / ERROR_VALIDACION | `<parametro>: El valor no tiene un formato valido` |
| Parámetro obligatorio ausente | 400 / ERROR_VALIDACION | `<parametro>: El parametro es obligatorio` |
| JSON roto, incompatible con el DTO o cuerpo obligatorio ausente | 400 / ERROR_VALIDACION | `El cuerpo debe contener un JSON valido y compatible con los campos esperados` |
| Content-Type no admitido por los conversores existentes | 415 / TIPO_CONTENIDO_NO_SOPORTADO | `El Content-Type de la solicitud no esta admitido` |

El 415 incluye `Accept` con los tipos que informa Spring cuando están disponibles. No agrega conversores ni habilita formatos nuevos. JSON normal, JSON con charset y los tipos compatibles `application/*+json` conservan su funcionamiento. No se devuelve el cuerpo recibido, el valor rechazado ni el detalle interno de las excepciones.

## Contratos que se conservan

- Suscripciones mantiene su manejador local para UUID: `idSuscripcion: El identificador debe ser un UUID valido`.
- Cuidado compartido mantiene su manejador local para JSON, perfil y UUID: `El JSON, perfil o identificador no tiene un formato valido`.
- El manejador global conserva los mensajes específicos de `fecha`, `fechaNacimiento`, `valorPeso`, `intervaloValor`, `fechaHoraInicio` y `fechaFin`.
- Los parámetros opcionales siguen siendo opcionales. La validación del DTO sigue devolviendo 400 / ERROR_VALIDACION.
- Los métodos HTTP no permitidos conservan 405 / METODO_NO_PERMITIDO y la cabecera `Allow`.
- Seguridad se evalúa antes del binding MVC: una ruta protegida sin sesión puede responder 401 aunque la petición también tenga datos inválidos. No se cambia el filtro JWT.
- El webhook de Mercado Pago conserva la verificación de firma antes de interpretar el JSON y sus respuestas sin cuerpo; no se aplica un contrato nuevo al proveedor.

## Pruebas y resultado

`ErroresEntradaControllerTests` contiene 41 casos HTTP con MockMvc, controllers reales y services simulados. Cubre UUID en varios módulos y query, conversión de entero/enum/fecha, parámetro obligatorio ausente, JSON roto y cuerpos vacíos/nulos, formatos no admitidos, entradas válidas y conservación de los contratos anteriores. En cada rechazo comprueba que ningún service fue invocado y verifica los tres campos de la respuesta y su timestamp.

Antes de la corrección, 26 de esos casos fallaron porque recibían 500. Después pasan los 41. Estas pruebas no usan PostgreSQL: comprueban el rechazo anterior al acceso al negocio.

Regresión completa con Java 21, `clean verify`, JVM separada por clase y la misma selección de `.github/workflows/backend-qa.yml`: **1048 pruebas aprobadas, sin fallos, errores ni omisiones**. Incluye las integraciones existentes con PostgreSQL 17.6 temporal y Testcontainers. No se utilizaron datos de QA para la regresión. La nueva clase termina en `Tests`, por lo que queda incluida en el patrón `*Tests` de CI sin cambiar el workflow. La ejecución remota de GitHub sigue pendiente de publicación.

## Trabajo separado

API-05: diagnóstico del error inesperado. API-06: longitudes que hoy dependen de la base. API-07: email duplicado y carrera de registro. API-08: preautenticación ausente/inválida. REC-10: estado de recordatorio desconocido. ALB-01: longitud del nombre del álbum. Estos tickets siguen pendientes y no forman parte de API-01 a API-04.
