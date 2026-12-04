# Respuestas de error y diagnóstico

## Alcance

API-01 a API-04, implementadas el 1 de diciembre de 2026. El cambio está en `GlobalExceptionHandler`: los errores de formato se rechazan durante la lectura y conversión de la petición, antes de ejecutar el método del controller y sus servicios. No modifica reglas del negocio, permisos, repositories ni el esquema de la base.

## Contrato

Las respuestas conservan los campos comunes `codigo`, `mensaje` y `timestamp` (instante ISO 8601). La excepción específica es `400 / CODIGO_INVALIDO`: agrega `intentosRestantes`, entero no negativo, mediante `ErrorCodigoVerificacionResponse`. Los demás errores mantienen `ErrorResponse` y sus tres campos. El detalle de 2FA está en [2fa_limites.md](2fa_limites.md).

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

## Pruebas y resultado de API-01 a API-04

`ErroresEntradaControllerTests` contiene 41 casos HTTP con MockMvc, controllers reales y services simulados. Cubre UUID en varios módulos y query, conversión de entero/enum/fecha, parámetro obligatorio ausente, JSON roto y cuerpos vacíos/nulos, formatos no admitidos, entradas válidas y conservación de los contratos anteriores. En cada rechazo comprueba que ningún service fue invocado y verifica los tres campos de la respuesta y su timestamp.

Antes de la corrección, 26 de esos casos fallaron porque recibían 500. Después pasan los 41. Estas pruebas no usan PostgreSQL: comprueban el rechazo anterior al acceso al negocio.

Regresión completa con Java 21, `clean verify`, JVM separada por clase y la misma selección de `.github/workflows/backend-qa.yml`: **1048 pruebas aprobadas, sin fallos, errores ni omisiones**. Incluye las integraciones existentes con PostgreSQL 17.6 temporal y Testcontainers. No se utilizaron datos de QA para la regresión. La nueva clase termina en `Tests`, por lo que queda incluida en el patrón `*Tests` de CI sin cambiar el workflow. La ejecución remota de GitHub sigue pendiente de publicación.

## Diagnóstico de errores inesperados — API-05

El manejador genérico mantiene **500 / ERROR_INTERNO**, el mensaje `Ocurrio un error inesperado` y los tres campos públicos existentes. Agrega un registro de nivel ERROR en `GlobalExceptionHandler`, visible en la salida del backend y en `docker logs mismascotas-qa-backend-1` para QA.

El diagnóstico contiene el tipo de excepción, sus causas y excepciones suprimidas, y la traza con clase, método, archivo y línea. Si encuentra una SQLException, incluye el SQLState únicamente cuando tiene cinco caracteres alfanuméricos ASCII en mayúsculas. Se limita a 16 excepciones distintas y 40 marcos por excepción; detecta referencias repetidas para acotar el diagnóstico.

Los mensajes originales de las excepciones se omiten porque pueden contener SQL, cuerpos o credenciales. Tampoco se adjunta el Throwable original al logger: un appender podría volver a imprimir sus mensajes. El manejador no recibe ni registra cuerpos, cabeceras, parámetros, tokens o datos de usuario. El contrato de respuesta y la clasificación de errores esperados no cambian. Este trabajo se aplica al manejador genérico; los logs específicos de otros componentes conservan su comportamiento.

### Verificación de API-05

`DiagnosticoErroresControllerTests`: 11 casos HTTP con AuthController real, AuthService simulado y captura del logger del manejador, más una prueba unitaria defensiva del diagnóstico ante un ciclo de causas. Esta última no afirma que Spring acepte ciclos durante la resolución HTTP.

- Un fallo forzado con causa SQL deja tipo, SQLState y ubicaciones del error y su causa; conserva el 500 público genérico.
- Contraseña, email, código, access/refresh tokens y SQL incluidos en los mensajes de prueba no aparecen en el log ni en la respuesta. Tampoco las cabeceras o query de prueba, ni el mensaje de una excepción suprimida.
- Un error sin mensaje sigue siendo diagnosticable. Un SQLState con texto ajeno al formato se omite. Una cadena excesiva produce un diagnóstico acotado.
- Los rechazos por validación, reglas del negocio, credenciales, permisos, Premium y recurso ausente conservan su código y no generan un ERROR del manejador genérico. El JSON inválido sigue devolviendo 400 antes del servicio.

Regresión dirigida (`clean test`, Java 21, JVM separada por clase, selección `*ControllerTests,DesactivacionPropiaPostgresIT`): **191 pruebas aprobadas, sin fallos, errores ni omisiones**. Incluye todos los controllers y 28 integraciones existentes con PostgreSQL 17.6 real en Testcontainers; entre ellas, un 500 forzado con rollback local y recuperación por reintento. La captura precisa de logs corresponde a las pruebas nuevas con servicios simulados. No se repitió toda la suite histórica de 1048 ni se ejecutó Postman para este cambio. La clase nueva queda incluida en el patrón `*Tests` de CI; la ejecución remota requiere publicar los cambios.

## Longitudes de entrada — API-06

| Petición / campo | Máximo existente en PostgreSQL |
| --- | --- |
| Registro de cuenta: `nombre` | 100 caracteres |
| Registro de cuenta: `email` normalizado | 150 caracteres |
| Alta de badge: `texto` | 100 caracteres |
| Alta de badge: `emoji` | 10 caracteres |
| Alta de foto: `formato` | 20 caracteres |

Los DTO usan `CodePointLength`, disponible en Hibernate Validator ya incluido en el proyecto. Se cuentan puntos de código Unicode, como `char_length` en PostgreSQL: un carácter suplementario como 🐾 cuenta uno. Una combinación visual formada por varios puntos de código cuenta varios; no se impone un cupo de diez emojis visuales. El exceso devuelve **400 / ERROR_VALIDACION**, con `<campo>: No puede superar los <máximo> caracteres`, antes de llamar al service. Los campos opcionales siguen admitiendo null. El email se valida después de la normalización existente de espacios exteriores y mayúsculas. No se cambian columnas, cuotas Premium ni el nombre de álbum: ALB-01 sigue separado.

## Email duplicado — API-07

`EmailYaRegistradoException` devuelve **409 / ERROR_NEGOCIO**, mensaje `El email ya esta registrado`. Se conserva el contrato público anterior. El estado HTTP ya no depende de buscar frases en un mensaje de IllegalArgumentException; estas últimas conservan 400 / ERROR_NEGOCIO.

AuthService mantiene la consulta previa y confirma la inserción mediante `UsuarioRepository.saveAndFlush`. Si dos peticiones superan esa consulta, la restricción única de PostgreSQL decide cuál inserta. Se traduce únicamente el fallo Hibernate asociado a **`usuario_email_key` y SQLState `23505`**. Otro fallo de persistencia se propaga y conserva su clasificación; no se adivina la causa por textos.

La inserción termina en la transacción del repository antes de continuar con auditoría y emisión del 2FA. El registro rechazado por duplicidad no genera cuenta, código, correo ni sesión adicionales. No se agrega una transacción que englobe todo AuthService ni se altera el flujo transaccional del 2FA. La cuenta existente, incluida una inactiva, conserva sus datos.

## Preautenticación — API-08

Con un cuerpo válido de verificación, `POST /auth/verificar-codigo` sin Authorization, con esquema incorrecto o Bearer vacío devuelve **401 / NO_AUTENTICADO**, mensaje `Credenciales invalidas`, antes de llamar al service. Un JWT inválido, vencido, de acceso, sin versión, con versión anterior o asociado a una cuenta no disponible conserva el mismo rechazo sin reservar un intento ni crear una sesión.

La sintaxis Bearer válida y la validación central de JWT no cambian. Un código incorrecto con una preautenticación válida sigue devolviendo 400 / CODIGO_INVALIDO y consume un intento según la política existente. La validación MVC del cuerpo sigue ocurriendo antes de ejecutar el método: un JSON roto o un código obligatorio ausente conserva su error 400; este ticket no modifica el filtro JWT ni incorpora reglas nuevas de contraseñas.

## Pruebas de API-06 a API-08

- **Unitarias (7):** excepción explícita del email existente; traducción de la restricción concreta; otras restricciones/SQLState y mensajes parecidos conservan el fallo original; registro válido mantiene el desafío 2FA.
- **HTTP con MockMvc y services simulados (28):** límites exactos y exceso en los cinco campos, Unicode, campos opcionales nulos, cabeceras ausentes/incorrectas/vacías y clasificación independiente del texto de excepción. Los rechazos de formato no llaman a los services.
- **HTTP y PostgreSQL real (27):** persistencia en el máximo y rechazo atómico del exceso; comparación con char_length; normalización y duplicidad sin modificar la cuenta; cuenta inactiva conservada; otra restricción de base sigue devolviendo 500 sin escrituras; preautenticaciones rechazadas dejan código e intentos intactos y no crean refresh; código válido crea sesión y el incorrecto consume un intento.
- **Carrera de registro:** una barrera en el codificador de la prueba garantiza que las dos peticiones ya superaron existsByEmail antes de insertar. Se comprueban exactamente una cuenta, un código, un correo y una auditoría de alta; respuestas 200 y 409, sin refresh previo al 2FA. La restricción única se ejecuta en PostgreSQL real.

Regresión completa con la selección actualizada de CI, Java 21 y `clean verify`: **1122 pruebas aprobadas, sin fallos, errores ni omisiones**. La integración `ValidacionesEntradaPostgresIT` se agregó expresamente al workflow; las dos clases nuevas terminadas en `Tests` quedan incluidas por el patrón existente. Se usaron bases descartables; la ejecución remota de GitHub requiere publicar los cambios.

## Trabajo separado

REC-10 completada: nuevoEstado desconocido devuelve 400 / ERROR_VALIDACION; falta de un estado válido necesario conserva 500 / ESTADO_NO_CONFIGURADO y rollback. Contrato y pruebas en `recordatorios_api.md`. ALB-01 completada el 3 de diciembre de 2026: el nombre del álbum admite 150 caracteres Unicode y rechaza 151 con 400 / ERROR_VALIDACION. Contrato y pruebas en `albumes_premium.md`. No se refactorizaron servicios ni se reorganizaron módulos.
