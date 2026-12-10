# Backlog MVP por módulo

Fecha de revisión: 10 de diciembre de 2026. Se conservan las fechas de los cierres históricos.

Cada ticket define un cambio o una comprobación concreta y un resultado verificable. Las pruebas necesarias para un cambio forman parte de ese ticket; no se considera terminado solo por tener código escrito.

## Estado del desarrollo del backend

**Cerrado para el MVP el 3 de diciembre de 2026, por decisión del usuario.**
No quedan tickets de desarrollo del backend dentro del alcance acordado. Los
próximos cambios se abrirán a partir de las devoluciones de QA, con un ticket
concreto por defecto: módulo, versión probada, pasos para reproducir, resultado
esperado y criterio de cierre.

La última implementación es ALB-01/03 (`1f50441`), con evidencia en `83adafd`:
validación del nombre y conservación de accesos multimedia verificadas con
PostgreSQL real, regresión y Postman; QA local actualizado automáticamente.

El rate limiting y los límites adicionales de contraseña quedan fuera del MVP.
Los controles actuales de 2FA y sesiones se conservan. La integración web, la
publicación, la distribución de QA y el ensayo de la presentación continúan en
sus tickets de entrega; este cierre corresponde al desarrollo del backend.

## Alcance y prioridades

- **P1:** primera prioridad de trabajo o condición de cierre de la entrega correspondiente.
- **P2:** mejora recomendada, posterior al recorrido principal; no se convierte automáticamente en un bloqueo de la demo.
- Las tablas de la sección de tickets pendientes corresponden al trabajo de integración y entrega. Las mejoras posteriores se registran aparte, fuera del cierre del MVP. SES-01 a SES-10, PAG-01 a PAG-04, API-01 a API-08, REC-01 a REC-10 y ALB-01 a ALB-03 ya están completadas y se registran aparte.
- Los tickets web son de **verificación e integración por flujo**. Su creación no significa que el equipo deba reconstruir una pantalla que ya funciona. Si se comprueba que está resuelta, cerrar con evidencia; si falta una implementación o aparece un defecto, abrir un ticket pequeño vinculado.
- El backend de Mercado Pago, Premium, cuidado compartido, recurrencias, calendario y PDF ya está construido. No reabrir esos módulos completos.
- El alcance del calendario **en la interfaz web** queda por confirmar con el equipo; no se agrega una nueva pantalla a este backlog por suposición. La API está terminada. Tampoco se incorpora edición de perfil o recuperación de contraseña sin cerrar su alcance.

## Trabajo completado y publicación

- REL-01 completada: los cambios de ALB-01/03 y el cierre del backlog están
  publicados en `backend` hasta `6da369d`. El CI de ese commit aprobó ambos
  grupos de pruebas, la verificación de imágenes QA y la publicación de backend
  y DB en Docker Hub. Evidencia: [ejecución de CI](https://github.com/EstebanCandioti/MisMascotas/actions/runs/47146959951).
  Las imágenes publicadas usan la referencia `sha-6da369dc935e07290af5f3d4b888c51341742b12`.
  REL-02 sigue pendiente para identificar la versión candidata completa con la web;
  la publicación de estas dos imágenes no cierra el paquete de distribución.

- Contratos de Obsidian actualizados el 3 de diciembre de 2026 en
  `C:/Users/Esteban/Documents/Obsidian IES/PP2/Proyecto/Arquitectura/Backend`.
  Se revisaron las notas existentes y se agregaron los módulos faltantes,
  índice y convenciones comunes, contrastando las rutas y los DTO del backend
  `6da369d`. El índice es `Contratos Backend.md`. Son archivos locales del vault,
  no archivos publicados por este repositorio. Los PDF de tickets del equipo
  siguen correspondiendo a la preparación del 1 de diciembre; este backlog es
  el registro vigente del estado y las decisiones.

- ALB-01 a ALB-03: decisión acordada y aplicada. Nombre de hasta 150 caracteres
  Unicode y conservación de accesos multimedia con mascota eliminada, manteniendo
  permisos y Premium. Unitarias, HTTP/PostgreSQL, regresión de CI y colección
  Postman verificadas. QA local actualizado mediante el commit `1f50441`.
  Contrato y resultados por tipo en `albumes_premium.md`.

- REC-10: nuevoEstado desconocido o vacío devuelve 400 / ERROR_VALIDACION antes de consultar el catálogo; un estado válido ausente conserva 500 / ESTADO_NO_CONFIGURADO y el rollback. 32 pruebas nuevas (13 unitarias y 19 HTTP/PostgreSQL) y regresión dirigida de 299 aprobadas, sin omisiones. Contrato y evidencia por tipo en `recordatorios_api.md`.

- API-06 a API-08: longitudes coherentes con PostgreSQL, duplicidad de email explícita y carrera de registro resuelta por la restricción única, y preautenticación ausente/inválida con 401. 62 casos nuevos: 7 unitarios, 28 HTTP y 27 HTTP/PostgreSQL. Regresión completa: 1122 pruebas aprobadas, sin omisiones; integración nueva incluida en CI. No se modifican JWT, Premium ni el esquema. Contrato y pruebas en `errores_api.md`.

- API-05: el 500 inesperado registra tipo, causas, ubicación en el código y SQLState válido; omite mensajes originales y datos de la petición. 11 pruebas HTTP con captura de logs y una unitaria defensiva. Regresión dirigida: 191 pruebas aprobadas, sin omisiones, incluyendo 28 integraciones existentes con PostgreSQL real. No se repitió la suite completa de API-01 a API-04. Detalle en `errores_api.md`.

- API-01 a API-04: errores de tipo/UUID, parámetros obligatorios, JSON y Content-Type con respuestas 400/415 uniformes. Se conservan los contratos locales y específicos. 41 casos HTTP nuevos; 26 reproducían el defecto antes de corregirlo. Regresión completa: 1048 pruebas aprobadas, sin omisiones. Contrato y alcance de las pruebas: `errores_api.md`.

- SES-01: contrato de `DELETE /usuario/me` y regla de reactivación.
- PAG-01: decisión cerrada el 1 de diciembre de 2026. Desactivar la cuenta cancela automáticamente la renovación en Mercado Pago, sin pedir una cancelación manual previa. Integración y verificaciones completadas con SES-07.
- SES-02: `Usuario.versionSesion` y Flyway V15. Commit local `9fcb96d`; QA local actualizado con conservación de datos. Regresión de esa etapa: 901 pruebas aprobadas, sin omisiones.
- SES-03A/03B: versión firmada en ambos JWT y validación de preautenticación antes de reservar y consumir el 2FA. Regresión completa: 922 pruebas aprobadas, sin omisiones; 21 casos nuevos. El control del access token en el filtro se completó con SES-04.
- SES-04/05: filtro con cuenta activa, identidad y versión actuales; renovación con cuenta activa y orden de bloqueo cuenta → refresh. 28 casos nuevos de HTTP/PostgreSQL y regresión completa de 950 pruebas aprobadas, sin omisiones. Detalle en `control_sesiones.md`.
- SES-06: servicio transaccional de desactivación, revocación total y auditoría. SES-08/09: reactivación y carreras con PostgreSQL real. Regresión completa de 973 pruebas aprobadas, sin omisiones; 23 casos nuevos.
- SES-07 y PAG-02/03/04: endpoint propio con cancelación confirmada de MP, recuperación por reintento y pruebas HTTP/PostgreSQL. Contrato: `desactivacion_cuenta_api.md`.
- SES-10: regresión completa aprobada (1007 pruebas, sin omisiones) y colección Postman ejecutada en QA (27 solicitudes, 47 aserciones). Comprobación SQL de revocaciones y auditoría. Resultados por tipo en `control_sesiones.md`.
- SES, API y REC integrados mediante la PR #10 en `674ec9d`. ALB-01/03 y su evidencia (`1f50441` y `83adafd`) se publicaron en `backend` junto con el cierre del backlog (`6da369d`); REL-01 completada con CI aprobado.
- Se integró el ajuste remoto `257090b` de CI: se conserva la ejecución en grupos aislados y se incluyen las integraciones locales de cuentas, sesiones, validaciones y recordatorios. REL-01 quedó completada con el push y el CI aprobado de `6da369d`; los pasos de distribución continúan en REL-02/03.

## Soporte backend de WEB-ALB-03 — retomado por pedido de Esteban

El 10/12/2026 se autorizó una excepción acotada al cierre del backend: descubrir
álbumes accesibles de mascotas activas o eliminadas mediante `GET /albumes` y
devolver nombre, estado de eliminación y propietario real de la mascota.
El cambio no reactiva mascotas ni modifica Premium, pagos, JWT o esquema.

Implementación y contrato: [albumes_descubrimiento.md](albumes_descubrimiento.md).
La integración web de WEB-ALB-03 continúa pendiente y requiere adoptar este
contrato; terminar el soporte del backend no cierra el ticket de interfaz.
WEB-ALB-02 está cerrado por confirmación de Esteban. Los PDF del equipo no se editan.

Soporte backend completado: HTTP/PostgreSQL, regresión de CI y Postman/Newman contra QA actualizado aprobados. Resultados por tipo en el contrato. La integración web sigue pendiente.

## Tickets pendientes

### Cuentas, sesiones y pagos

SES-01 a SES-10 y PAG-01 a PAG-04 están completadas. La desactivación cancela las renovaciones confirmadas en MP y corta todas las sesiones; reactivar exige login nuevo. El contrato, las pruebas por tipo y la colección QA están documentados en `desactivacion_cuenta_api.md`, `control_sesiones.md` y `postman/README_cuentas_sesiones.md`. No hay tickets pendientes de estas etapas; están integradas mediante la PR #10. REL-01 completó la publicación de los cambios locales posteriores. No se reabren los pagos recurrentes.

### Respuestas de error y diagnóstico del backend

API-01 a API-08 completadas. Contrato y pruebas en `errores_api.md`. No quedan tickets pendientes de este bloque. REC-10 y ALB-01 están completadas en sus respectivos módulos.

### Recordatorios del backend

REC-01 a REC-10 completadas. REC-10 corrige la clasificación del estado recibido y conserva permisos y operaciones existentes. Contrato y pruebas en `recordatorios_api.md`. El front web de recordatorios sigue fuera del MVP.

### Álbumes del backend

ALB-01 completada: crear y editar admiten 150 caracteres Unicode y rechazan
151 con 400 / ERROR_VALIDACION, sin escrituras parciales.

ALB-02 definida y ALB-03 implementada: eliminar la mascota no cambia los accesos
de álbumes/fotos. Se conservan propietario, invitados y matriz Premium; la
revocación del vínculo sigue quitando acceso. Crear álbumes nuevos requiere
mascota activa. No se implementa purga ni se reactivan mascotas.

Contrato, casos HTTP/PostgreSQL y colección Postman: `albumes_premium.md`.
No quedan tickets pendientes de este bloque.

### Sesión del front web

Tickets de verificación: el estado actual de estas pantallas debe confirmarse con el equipo. Si faltan o fallan, abrir un defecto o una integración concreta vinculada, con alcance propio.

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| WEB-AUT-01 | P1 | Verificar la renovación automática de la sesión. | Con access token vencido y refresh válido, una operación se recupera sin pedir login. Refresh inválido vuelve al login sin bucle de solicitudes. |
| WEB-AUT-02 | P1 | Verificar el reenvío, la espera y los rechazos del 2FA en pantalla. | El reenvío usa POST /auth/reenviar-codigo con el token de preautenticación, sin conservar la contraseña. La pantalla obtiene intentosRestantes y reenvioDisponibleEnSegundos del 200 de registro/login/reenvío. Al recargar, consulta GET /auth/estado-codigo con la preautenticación vigente y recupera ambos valores sin pedir otro código. Inicia la cuenta regresiva con la espera recibida y la actualiza con Retry-After si recibe 429. Muestra intentosRestantes del 400 / CODIGO_INVALIDO; con 0 informa que el código no admite más verificaciones y ofrece otro. Permite reintentar al finalizar la espera y nunca afirma un acceso exitoso ante un rechazo. Si vence la preautenticación, vuelve al login sin reiniciar la espera. Contrato: docs/2fa_limites.md. |

### Pagos del front web

Verificación por flujo; no asumir que falta toda la implementación.

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| WEB-PAG-01 | P1 | Verificar la contratación de Premium. | Desde la web se obtiene el checkout y se completa un pago de prueba. El plan se actualiza desde el backend; volver del checkout no acredita Premium por sí solo. |
| WEB-PAG-02 | P1 | Verificar consulta y cancelación de la suscripción. | La web muestra estado y cobertura pagada. Cancelar se refleja en Mercado Pago/backend y conserva la vigencia ya abonada. |

### Cuidado compartido del front web — completado

**Cierre confirmado por Esteban el 09/12/2026:** cuidado compartido terminado. WEB-CUI-01, WEB-CUI-02 y WEB-CUI-03 quedan completados. Este registro incorpora la confirmación del responsable; no corresponde a una nueva ejecución de pruebas del agente.

La API ya está implementada. Estos tickets cierran la integración visible.

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| WEB-CUI-01 | P1 | **Completado.** Verificar invitación y bandeja del propietario. | Enviar una invitación por email muestra su estado y el cupo correcto. Una invitación pendiente no concede acceso. |
| WEB-CUI-02 | P1 | **Completado.** Verificar aceptación y rechazo del destinatario. | Cada acción actualiza la invitación; aceptar habilita el acceso correspondiente y rechazar no lo concede. Probar con una cuenta destinataria distinta. |
| WEB-CUI-03 | P1 | **Completado.** Verificar revocación y salida del cuidado compartido. | Al revocar o salir, el invitado pierde acceso usando su misma sesión. Las pantallas no siguen mostrando el acceso como vigente. |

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

### Regresión funcional de la web — completado

**Cierre confirmado por Esteban el 08/12/2026:** PDF 06 terminado. QA-MAS-01 y QA-CLI-01 quedan completados. Este registro incorpora la confirmación del responsable; no corresponde a una nueva ejecución de pruebas del agente.

No implican que los módulos estén sin implementar. No agrupar la reparación de todos los defectos dentro del ticket de ejecución.

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
| QA-MAS-01 | P1 | **Completado.** Ejecutar el recorrido de mascotas incluido en la demo. | Registrar resultados de alta, consulta, edición y borrado propios; cupo Free y rechazo de escrituras del invitado. Abrir un defecto por fallo. |
| QA-CLI-01 | P1 | **Completado.** Ejecutar el recorrido de historial clínico incluido en la demo. | Registrar resultados de consulta y alta según permisos, con Peso, Consulta y Vacuna. Comprobar lectura compartida y rechazo de escritura no autorizada. |

### Publicación y distribución QA

REL-01 está completada y su evidencia figura en Trabajo completado y publicación. REL-02 precede a REL-03; las dos pruebas de entorno usan ese mismo paquete.

| Ticket | Prioridad | Tarea | Criterio de cierre |
| --- | --- | --- | --- |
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

## Dependencias para la entrega

1. El equipo web y QA verifican los flujos contra una versión identificada que incluya SES y ALB-01/03.
2. REL-01 está completada. REL-02 identifica la versión candidata completa y publica las imágenes que todavía falten, incluida la web.
3. REL-03 y las pruebas de entorno usan las imágenes de REL-02. El ensayo DEM-02 usa ese mismo paquete.
4. LGN-01/02 y el rate limiting están postergados y no condicionan el cierre del backend MVP.

## Fuera del cierre actual o postergado

- Recordatorios en el front web: descartados para este MVP por decisión del usuario. No agrega pantallas ni notificaciones de recordatorios este backlog.
- Mobile: pospuesto para concentrar la presentación en web.
- S3/carga binaria: prioridad baja, sin bloquear la entrega; se mantienen las URLs.
- Push, edición de badges, selección de varias mascotas por álbum y pantalla de consulta de auditoría: postergados.
- Impresión física del PDF: pendiente aceptada, sin bloquear la revisión digital.
- Purga física de datos históricos y limpieza programada de tokens: mejoras posteriores; no son parte de la desactivación lógica.

### Rate limiting y protección adicional del login — posterior al MVP

Decisión del 3 de diciembre de 2026: postergar LGN-01/02 y la implementación de
rate limiting. Se conserva la propuesta de un componente central con filtros
registrados y ordenados en el builder de `SecurityConfig`, y un servicio que
mantenga reglas y contadores. El filtro JWT mantiene su responsabilidad actual.
Cantidad, ventana, claves por IP/cuenta/usuario y endpoints se definirán antes
de implementar; la discusión no aprueba límites concretos ni un motor nuevo.
La emisión y verificación 2FA conservan sus controles actuales.

| Ticket | Estado | Tarea posterior | Criterio de cierre futuro |
| --- | --- | --- | --- |
| LGN-01 | Postergado fuera del MVP | Definir la política de limitación del login y el alcance inicial del rate limiting. | Acordar cantidad, ventana, alcance por IP/cuenta, espera y recuperación con ejemplos verificables. Distinguir llamadas totales de intentos fallidos y conservar los límites del 2FA. |
| LGN-02 | Postergado fuera del MVP | Aplicar la política aprobada. Depende de LGN-01. | HTTP y concurrencia: el exceso devuelve 429 con espera informada y el uso legítimo se recupera al cumplirse el plazo. Verificar el orden de los filtros y la conservación de los controles actuales. |

## Cómo cerrar y mantener un ticket

Registrar responsable, estado, commit o PR, tipo de prueba y resultado. En las verificaciones web agregar la versión probada y los defectos vinculados. No presentar una prueba omitida o bloqueada como aprobada.

Si una decisión cambia el alcance, actualizar el ticket antes de implementar. Los contratos específicos permanecen en los documentos de cada módulo; este archivo es el índice vigente del trabajo pendiente.
