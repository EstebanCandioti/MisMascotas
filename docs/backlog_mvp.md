# Backlog MVP por módulo

Fecha de revisión: 1 de diciembre de 2026.

Cada ticket define un cambio o una comprobación concreta y un resultado verificable. Las pruebas necesarias para un cambio forman parte de ese ticket; no se considera terminado solo por tener código escrito.

## Alcance y prioridades

- **P1:** primera prioridad de trabajo o condición de cierre de la entrega correspondiente.
- **P2:** mejora recomendada, posterior al recorrido principal; no se convierte automáticamente en un bloqueo de la demo.
- Todos los tickets de las tablas siguen pendientes. SES-01, SES-02 y la decisión PAG-01 ya están completadas y se registran aparte.
- Los tickets web son de **verificación e integración por flujo**. Su creación no significa que el equipo deba reconstruir una pantalla que ya funciona. Si se comprueba que está resuelta, cerrar con evidencia; si falta una implementación o aparece un defecto, abrir un ticket pequeño vinculado.
- El backend de Mercado Pago, Premium, cuidado compartido, recurrencias, calendario y PDF ya está construido. No reabrir esos módulos completos.
- El alcance del calendario **en la interfaz web** queda por confirmar con el equipo; no se agrega una nueva pantalla a este backlog por suposición. La API está terminada. Tampoco se incorpora edición de perfil o recuperación de contraseña sin cerrar su alcance.

## Trabajo completado y publicación

- SES-01: contrato de `DELETE /usuario/me` y regla de reactivación.
- PAG-01: decisión cerrada el 1 de diciembre de 2026. Desactivar la cuenta cancela automáticamente la renovación en Mercado Pago, sin pedir una cancelación manual previa. Falta conectar y verificar ese comportamiento.
- SES-02: `Usuario.versionSesion` y Flyway V15. Commit local `9fcb96d`; QA local actualizado con conservación de datos. Última regresión registrada: 901 pruebas aprobadas, sin omisiones.
- Los controles efectivos y el endpoint de desactivación siguen pendientes de las tareas SES siguientes.
- `origin/backend` revisado: `0df0222`, integración de la PR #9 con los límites del 2FA. SES-01/02 aún no están integradas allí.
- `origin/fix-2fa-atomico` contiene `257090b`, con ajustes de CI que no están en la copia local revisada. REL-01 debe revisar esa divergencia, sin sobrescribir trabajo ajeno.

## Tickets pendientes

### Cuentas y sesiones

SES-01 y SES-02 están completadas. Los sufijos A/B/C dividen las tareas originales sin perder su referencia. SES-06 conserva una sola operación porque sus efectos deben ser atómicos.

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| SES-03A | P1 | Agregar versionSesion a los JWT de acceso y preautenticación. | Las pruebas del generador comprueban el valor firmado y su lectura. No cambiar las duraciones. |
| SES-03B | P1 | Validar la versión de preautenticación en la verificación 2FA. | Un token anterior no crea sesión ni consume un código nuevo después de reactivar. Se conserva el límite de intentos. |
| SES-04 | P1 | Validar cuenta activa y versión en el filtro JWT. | HTTP: cuenta activa y versión actual pasan; cuenta inactiva, inexistente o versión anterior/ausente reciben 401 sin ejecutar el controlador. |
| SES-05 | P1 | Validar y bloquear la cuenta durante la renovación del refresh. | PostgreSQL: una cuenta inactiva no genera reemplazos. Una cuenta activa conserva la rotación; se usa el mismo orden de bloqueos que en desactivación. |
| SES-06 | P1 | Implementar el servicio transaccional de desactivación. | En una transacción: inactivar, incrementar versión, revocar todos los refresh, invalidar códigos y encolar auditoría. Un fallo forzado revierte todo. |
| SES-07 | P1 | Exponer DELETE /usuario/me. | HTTP: sesión propia válida devuelve 204; sin autenticación devuelve 401. Ningún dato recibido permite desactivar otra cuenta. |
| SES-08 | P1 | Probar el ciclo desactivar y reactivar. | PostgreSQL/HTTP: tokens viejos de varias sesiones siguen rechazados tras reactivar; un login y 2FA nuevos funcionan. Sin endpoint público de reactivación. |
| SES-09A | P1 | Probar la carrera entre refresh y desactivación. | Prueba concurrente en PostgreSQL real: al terminar la desactivación no queda un refresh utilizable; sin bloqueos cruzados. |
| SES-09B | P1 | Probar la carrera entre 2FA y desactivación. | Prueba concurrente en PostgreSQL real: ninguna sesión obtenida con la generación anterior permite acceder después de la desactivación. |
| SES-09C | P1 | Probar dos desactivaciones simultáneas. | PostgreSQL real: una sola transición y un solo incremento de versión; segunda operación rechazada y sin cambios parciales. |
| SES-10A | P1 | Preparar Postman para desactivación y rechazo de tokens. | Colección ejecutable con cuenta exclusiva, resultado esperado por paso y detención si falla la preparación. No agregar una ruta de reactivación para las pruebas. |
| SES-10B | P1 | Cerrar regresión y documentación de sesiones. | Suite y casos nuevos incluidos en CI, sin fallos; registrar tipos de prueba, resultados y contrato definitivo. |

### Pagos y desactivación

El webhook, las suscripciones, su consulta y la cancelación ya están implementados. PAG-01 queda completada con la regla de cancelación automática al desactivar la cuenta. Los tickets siguientes conectan ese flujo con la desactivación y cierran sus fallos; no reabren los pagos recurrentes.

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| PAG-02 | P1 | Definir la recuperación ante fallos de MP durante la desactivación. | Documentar estado local, respuesta y reintento para timeout, cancelación no confirmada y cancelación remota confirmada con falla local. No afirmar éxito sin confirmación. |
| PAG-03 | P1 | Conectar la desactivación con la cancelación existente. | Cancelar automáticamente la renovación habilitada de la cuenta, confirmar el resultado remoto y conservar pagos/vigencia. Una cuenta sin renovación no necesita una cancelación manual. Aplicar la recuperación acordada en PAG-02. |
| PAG-04 | P1 | Probar la cancelación automática al desactivar. | HTTP/PostgreSQL con proveedor simulado: sin suscripción, renovación activa, ya cancelada, timeout y fallo local posterior. Reintentar no duplica acciones ni auditoría y conserva los pagos. |

### Protección del login

LGN-02 depende de LGN-01. La protección de códigos 2FA ya está terminada.

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| LGN-01 | P2 | Definir la política de intentos de contraseña. | Fijar umbral, ventana, alcance por cuenta/IP, espera y recuperación con ejemplos verificables. No reutilizar por suposición los límites del 2FA. |
| LGN-02 | P2 | Aplicar la política aprobada a POST /auth/login. | HTTP y concurrencia: el exceso se rechaza según la política y el login legítimo se recupera al cumplirse la espera. No alterar los cinco intentos del 2FA. |

### Respuestas de error y diagnóstico del backend

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| API-01 | P1 | Manejar identificadores y parámetros con tipo incorrecto. | HTTP: UUID inválido en ruta y query devuelve 400 con ErrorResponse. Conservar los contratos específicos de suscripciones y cuidado compartido. |
| API-02 | P1 | Manejar parámetros obligatorios ausentes. | HTTP: omitir nuevoEstado devuelve 400 con un mensaje útil; no llega al servicio ni genera escrituras. |
| API-03 | P1 | Manejar JSON mal formado de forma general. | HTTP: JSON roto en login y en una escritura devuelve 400. Conservar los mensajes específicos existentes de fechas, peso e intervalo. |
| API-04 | P1 | Manejar Content-Type no admitido. | HTTP: un cuerpo con tipo no soportado devuelve 415 y ErrorResponse, sin cambiar los tipos aceptados por cada endpoint. |
| API-05 | P2 | Registrar la causa de errores inesperados. | Una excepción forzada deja diagnóstico en el servidor y mantiene el 500 público genérico. No registrar cuerpos, contraseñas, códigos ni tokens. |

### Recordatorios del backend

REC-01 a REC-09 ya están terminadas. Este ticket corrige un error de entrada; no agrega funcionalidades al front web.

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| REC-10 | P1 | Validar el estado recibido antes de buscarlo en el catálogo. | Estado desconocido enviado por el cliente devuelve 400 sin escrituras. Si falta un estado válido del catálogo, conservar el error interno de configuración. |

### Álbumes del backend

ALB-03 depende de ALB-02. No ampliar asociaciones a varias mascotas ni agregar edición de badges.

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| ALB-01 | P2 | Validar la longitud del nombre al crear y editar. | HTTP/PostgreSQL: 150 caracteres admitidos; 151 reciben 400 sin crear ni modificar el álbum. Sin cupos nuevos. |
| ALB-02 | P2 | Definir el acceso a álbumes cuando no quedan mascotas activas. | Matriz aprobada para propietario e invitados: consulta y eliminación, con asociaciones históricas y sin reactivar mascotas. |
| ALB-03 | P2 | Aplicar la regla aprobada para álbumes sin mascotas activas. | HTTP/PostgreSQL: permisos de ALB-02 cumplidos, terceros rechazados y datos conservados. Mantener la matriz Free/Premium existente. |

### Sesión del front web

Tickets de verificación: el estado actual de estas pantallas debe confirmarse con el equipo. Si faltan o fallan, abrir un defecto o una integración concreta vinculada, con alcance propio.

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| WEB-AUT-01 | P1 | Verificar la renovación automática de la sesión. | Con access token vencido y refresh válido, una operación se recupera sin pedir login. Refresh inválido vuelve al login sin bucle de solicitudes. |
| WEB-AUT-02 | P1 | Verificar la espera y los rechazos del 2FA en pantalla. | La pantalla representa el 429 y Retry-After, permite reintentar al finalizar la espera y muestra el rechazo de un código agotado sin afirmar un acceso exitoso. |

### Pagos del front web

Verificación por flujo; no asumir que falta toda la implementación.

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| WEB-PAG-01 | P1 | Verificar la contratación de Premium. | Desde la web se obtiene el checkout y se completa un pago de prueba. El plan se actualiza desde el backend; volver del checkout no acredita Premium por sí solo. |
| WEB-PAG-02 | P1 | Verificar consulta y cancelación de la suscripción. | La web muestra estado y cobertura pagada. Cancelar se refleja en Mercado Pago/backend y conserva la vigencia ya abonada. |

### Cuidado compartido del front web

La API ya está implementada. Estos tickets cierran la integración visible.

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| WEB-CUI-01 | P1 | Verificar invitación y bandeja del propietario. | Enviar una invitación por email muestra su estado y el cupo correcto. Una invitación pendiente no concede acceso. |
| WEB-CUI-02 | P1 | Verificar aceptación y rechazo del destinatario. | Cada acción actualiza la invitación; aceptar habilita el acceso correspondiente y rechazar no lo concede. Probar con una cuenta destinataria distinta. |
| WEB-CUI-03 | P1 | Verificar revocación y salida del cuidado compartido. | Al revocar o salir, el invitado pierde acceso usando su misma sesión. Las pantallas no siguen mostrando el acceso como vigente. |

### Premium y multimedia del front web

Verificaciones de interfaces existentes; no introducen S3, edición de badges ni reglas nuevas de Premium.

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| WEB-ALB-01 | P1 | Verificar gestión de álbumes según plan. | Free no crea ni edita; Premium sí. Al vencer, el propietario sigue consultando y puede eliminar. No alcanza con ocultar botones: comprobar la respuesta de la API. |
| WEB-FOT-01 | P1 | Verificar fotos por URL dentro de un álbum. | El propietario Premium carga fotos; Free no. Lectura compartida y eliminación propia siguen funcionando al vencer la cobertura. |
| WEB-MAS-01 | P1 | Verificar la edición de foto de perfil de mascota. | Ausencia conserva la foto; null explícito la retira. Asignar/reemplazar exige Premium y editar otros datos en Free no borra la foto. |
| WEB-BAD-01 | P1 | Verificar altas y bajas de badges. | La tercera activa se admite; la cuarta se rechaza. Eliminar libera cupo y sigue permitido con Premium vencido. Los invitados solo consultan. |

### PDF del front web

El generador y el endpoint están terminados. La prueba de impresión física permanece postergada.

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| WEB-PDF-01 | P1 | Verificar la descarga del historial clínico desde la web. | Un usuario Free con acceso descarga y abre el PDF real. Una mascota sin registros muestra el error acordado y un acceso revocado no permite descargar. |

### Regresión funcional de la web

No implican que los módulos estén sin implementar. No agrupar la reparación de todos los defectos dentro del ticket de ejecución.

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| QA-MAS-01 | P1 | Ejecutar el recorrido de mascotas incluido en la demo. | Registrar resultados de alta, consulta, edición y borrado propios; cupo Free y rechazo de escrituras del invitado. Abrir un defecto por fallo. |
| QA-CLI-01 | P1 | Ejecutar el recorrido de historial clínico incluido en la demo. | Registrar resultados de consulta y alta según permisos, con Peso, Consulta y Vacuna. Comprobar lectura compartida y rechazo de escritura no autorizada. |

### Publicación y distribución QA

REL-01 no requiere publicar cada mejora P2: se entrega el alcance aprobado y probado. REL-02 precede a REL-03; las dos pruebas de entorno usan ese mismo paquete.

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| REL-01 | P1 | Integrar y publicar el trabajo local pendiente del backend. | La rama de integración contiene los commits acordados y el CI del resultado final pasa. SES-01/02 están locales; revisar los cambios remotos de CI antes de preparar la PR. |
| REL-02 | P1 | Construir las imágenes de la versión candidata. | Backend, DB y web tienen una versión identificable; registrar commits y referencias de imágenes publicadas. No entregar una web histórica como si fuera la nueva. |
| REL-03 | P1 | Preparar el Compose y ZIP de la versión candidata. | El paquete referencia las imágenes verificadas e incluye instrucciones, configuración de ejemplo y Mailpit. No empaquetar secretos reales. |
| QA-ENV-01 | P1 | Probar una instalación nueva del paquete. | En un proyecto Docker aislado, arrancan los servicios, se carga el seed una sola vez y se completa login/2FA. Registrar las versiones realmente ejecutadas. |
| QA-ENV-02 | P1 | Probar la actualización de una instalación existente. | Con datos previos: pull y up aplican migraciones, conservan datos/volumen y no repiten el seed. No usar down -v. |

### Configuración y presentación

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| CFG-01 | P1 | Comprobar el estado de las credenciales de la entrega. | Registrar para JWT, SMTP y DB si las credenciales expuestas anteriormente ya se rotaron y si la configuración distribuida usa valores seguros. No copiar secretos al informe; abrir una tarea por rotación pendiente. |
| DEM-01 | P1 | Preparar las cuentas y los datos de la demostración. | Disponibles cuentas Free/Premium y vínculos propietario/Familia/Cuidador, mascotas e historial ficticios. Documentar acceso al correo de prueba y cómo preparar el estado inicial. |
| DEM-02 | P1 | Ensayar el guion de presentación. | Ejecutar el recorrido acordado con la versión candidata, registrar resultado y dejar una alternativa para pagos si no hay conexión al proveedor. No confundir la alternativa con un pago real. |

## Dependencias para empezar

1. SES-03A precede a SES-03B y SES-04. SES-05 y SES-06 deben compartir la regla de bloqueo de la cuenta.
2. PAG-01 está cerrada. PAG-02 precede a PAG-03; PAG-04 verifica la integración. Completar estos tickets antes de habilitar SES-07 como una operación completa.
3. SES-07 requiere SES-03B, SES-04, SES-05, SES-06 y la integración PAG-03/PAG-04. Después se cierran SES-08, las tres carreras de SES-09 y SES-10.
4. LGN-02 requiere LGN-01. ALB-03 requiere ALB-02.
5. El equipo web puede verificar pagos, cuidado compartido, multimedia y PDF en paralelo al backend. El cierre de sesión debe volver a verificarse con los cambios SES integrados.
6. REL-03 y las pruebas de entorno usan las imágenes finales de REL-02. El ensayo DEM-02 usa ese mismo paquete.

## Fuera del cierre actual o postergado

- Recordatorios en el front web: descartados para este MVP por decisión del usuario. No agrega pantallas ni notificaciones de recordatorios este backlog.
- Mobile: pospuesto para concentrar la presentación en web.
- S3/carga binaria: prioridad baja, sin bloquear la entrega; se mantienen las URLs.
- Push, edición de badges, selección de varias mascotas por álbum y pantalla de consulta de auditoría: postergados.
- Impresión física del PDF: pendiente aceptada, sin bloquear la revisión digital.
- Purga física de datos históricos y limpieza programada de tokens: mejoras posteriores; no son parte de la desactivación lógica.

## Cómo cerrar y mantener un ticket

Registrar responsable, estado, commit o PR, tipo de prueba y resultado. En las verificaciones web agregar la versión probada y los defectos vinculados. No presentar una prueba omitida o bloqueada como aprobada.

Si una decisión cambia el alcance, actualizar el ticket antes de implementar. Los contratos específicos permanecen en los documentos de cada módulo; este archivo es el índice vigente del trabajo pendiente.
