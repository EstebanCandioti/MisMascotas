# Recorrido QA manual — Cuidado compartido web

## Alcance y estado
WEB-CUI-01 está implementado, incluida la administración acordada y el acceso en la barra lateral. Esta guía es un recorrido para ejecutar manualmente; no registra pruebas manuales realizadas. WEB-CUI-02 también está implementado: detalle individual del enlace, retorno durante login/2FA y cambio de cuenta. Los resultados manuales deben registrarse al ejecutar este recorrido; las comprobaciones automatizadas se documentan por separado.

## Preparación
1. Frontend y backend QA levantados. Abrir Mailpit en http://localhost:8025 y tener acceso a sus correos ficticios. Usar el puerto de la web indicado por Vite.
2. Preparar cuentas registradas, activas y exclusivas: A propietaria Free, B destinataria Familia, C destinataria Cuidador y D tercer destinatario. E sirve para el conflicto por una cuarta invitación; P propietaria Premium es opcional para su comprobación. No usar cuentas personales.
3. A y P deben tener al menos una mascota propia activa. Usar datos ficticios y nombres reconocibles. Empezar sin vínculos/invitaciones pendientes entre estas cuentas, o cancelar/quitar los anteriores desde la interfaz.
4. Usar navegadores o perfiles separados para propietaria y destinatarias: dos pestañas del mismo perfil pueden compartir autenticación. Comprobar siempre qué cuenta está iniciada.
5. Registrar rama/commit y cambios locales, fecha, cuenta por alias (sin contraseña), pasos, UUID de invitación/acceso/mascota y resultado. En Network activar Fetch/XHR y Preserve log. No compartir Authorization, tokens, códigos 2FA ni correos con esos secretos. Una captura de estado o respuesta saneada alcanza.

## 1. Acceso y distribución
Con A, entrar por la barra lateral → Cuidado compartido. Ver las dos secciones: personas que cuidan conmigo y cuidados que compartieron conmigo. En pantalla ancha deben estar en columnas y, en móvil, una debajo de otra. Free debe mostrar ocupados/disponibles. Recargar y comprobar que los datos se recuperan.

## 2. Invitar por email y consultar pendiente
Desde A, Invitar a alguien → email de B → Familia → Enviar. Esperar un único aviso de invitación enviada y el cierre del diálogo. Enviadas debe mostrar B, Familia, Pendiente y vencimiento. Network: POST /cuidado-compartido/invitaciones 201 con emailInvitado/perfil, luego GET /cuidado-compartido/me 200. Guardar idInvitacion.

Repetir con C, perfil Cuidador. Cupo esperado desde cero: dos reservas, cero accesos activos, dos ocupados y uno disponible. Comprobar el correo en Mailpit; recordar que 201 acredita persistencia, no entrega SMTP.

Con B y C, entrar a la bandeja recibida y comprobar propietario, perfil y pendiente. Antes de aceptar, las mascotas de A no deben aparecer, tampoco después de recargar o volver a iniciar sesión. Visitar la ruta de una mascota de A no debe conceder su lectura.

## 3. Email inválido o inexistente
En A, abrir Invitar. Dejar vacío y escribir un email sin formato: el formulario no debe enviarse. Después escribir un email con formato válido que no exista en QA y seleccionar Cuidador. Debe responder 404/RECURSO_NO_ENCONTRADO con mensaje. El diálogo conserva email/perfil y no agrega una fila ni muestra éxito; cupo igual al anterior. Cancelar para continuar.

## 4. Aceptar y rechazar casos distintos desde la bandeja
Con B, aceptar la invitación Familia y confirmar. Esperar POST .../{idInvitacion}/aceptar 200 sin body, respuesta con invitacion/acceso y actualización de bandeja. Guardar idAcceso, que es distinto del ID de invitación. Las mascotas de A deben aparecer y permitir gestionar salud/recordatorios según Familia, sin editar/eliminar su perfil. Recargar y volver a iniciar sesión: el vínculo se conserva.

Con C, rechazar su invitación diferente y confirmar. Esperar POST .../{idInvitacion}/rechazar 200 sin body y estado Rechazada. No debe aparecer ningún acceso nuevo a las mascotas de A. Con A, Actualizar: desde el estado inicial de este recorrido deben quedar un acceso activo, cero reservas y dos lugares libres.

## 5. Cupo Free y cancelación
Desde A enviar otra invitación a C y otra a D sin aceptarlas. Con el acceso activo de B quedan tres ocupados y cero disponibles. Invitar a alguien debe estar deshabilitado con explicación. Cancelar la invitación de D y confirmar: POST .../{idInvitacion}/cancelar 200, estado Cancelada; después de actualizar queda un lugar libre y se habilita Invitar.

El rechazo 409/LIMITE_INVITADOS_ALCANZADO está cubierto por pruebas HTTP reales y UI controlada. Para provocarlo manualmente hace falta una carrera real: dos sesiones de A con el último lugar disponible y envíos a destinatarios distintos antes de ver el cambio. Si la actualización de foco bloquea el segundo envío, registrar que el formulario previno la carrera; no alterar estados internos para forzarla. Si se obtiene 409, conservar formulario/mensaje y no mostrar éxito.

## 6. Quitar acceso y salir
Con A, quitar el acceso de B: primero cancelar la confirmación y comprobar que nada cambie; después confirmar. Con B, volver al foco o Actualizar: las mascotas de A deben desaparecer y su detalle dejar de estar disponible.

Para probar salida, usar otra invitación vigente de C o crear una nueva si corresponde. Aceptarla como Cuidador; debe permitir consulta y confirmación de recordatorios de hoy, sin gestión de eventos clínicos ni edición de la mascota. Desde C, Dejar de participar → confirmar: vínculo retirado y mascotas de A fuera de su interfaz. Con A, actualizar y comprobar lugar liberado. La salida/revocación no elimina las mascotas.

## 7. Premium
Con P y mascota propia, enviar invitaciones a cuatro cuentas distintas que no tengan vínculo ni pendiente con P. Debe poder superar tres. Mostrar Sin límite de lugares; en GET /me, limite y disponibles deben ser null. Nunca representarlos como cero ni bloquear por contar tres personas.

## 8. Solicitudes lentas y errores de red
Aplicar throttling en DevTools antes de enviar: hacer doble clic y comprobar un solo POST. Mientras espera, no permitir cerrar con Cancelar o Escape ni editar/enviar otra vez. Un error conserva los datos y permite reintentar.

Si se consigue cortar la conexión después del 201 y antes del GET /me, debe mantenerse un único aviso de invitación enviada y la invitación confirmada, sin otro cartel de error. Invitar queda bloqueado hasta Actualizar con conexión restablecida. No repetir el POST automáticamente. Si no se puede aislar ese intervalo con Network, registrar el caso como no reproducido manualmente; ya tiene cobertura automatizada mediante solicitudes diferidas.

## 9. WEB-CUI-02 — Enlace, login y respuesta
Para probar la configuración HTTP nueva, reiniciar el proceso de desarrollo del front. Usar la URL del correo con la cuenta destinataria; el enlace es un atajo y la bandeja sigue funcionando sin él.
1. Desde Mailpit, abrir el enlace con ?invitacionId=UUID sin sesión. Iniciar sesión como destinataria, completar 2FA y verificar retorno a esa invitación. Recargar durante login/2FA y comprobar conservación del UUID.
2. Comprobar GET /cuidado-compartido/invitaciones/{id} con sesión; abrir el enlace o consultar no debe enviar POST ni conceder acceso. Con sesión iniciada, el enlace debe abrir la misma invitación directamente.
3. Usar dos invitaciones distintas para aceptar/rechazar y verificar GET /me y GET /mascotas después de cada respuesta confirmada. No pedir ni conceder un acceso usando idInvitacion como idAcceso.
4. Abrir el enlace con otra cuenta: 403, mensaje claro y ninguna acción concedida. El propietario puede consultar según contrato, pero no responder como destinatario.
5. Una pendiente vencida se consulta con estado EXPIRADA (GET 200); el intento de responder una que venció mientras estaba abierta debe mostrar 410/INVITACION_EXPIRADA, sin éxito.
6. Preparar un cambio incompatible desde otra sesión, por ejemplo cancelar mientras destinataria tiene abierta la confirmación: si llega a enviar, 409 y actualización del estado sin éxito falso. Una aceptación repetida puede ser idempotente y devolver 200; no esperar siempre 409 por repetir.
7. Para vencimiento, esperar el plazo real o preparar una fixture QA en backend con Esteban. Cambiar el reloj del navegador no vence una invitación del servidor. No modificar la base habitual durante este recorrido.

8. Aceptar con B, quitarle el acceso desde A y reabrir el correo con B. Debe mostrarse Aceptada, pero sin acceso compartido actual ni botones para volver a aceptar. Sus mascotas no deben reaparecer tras recargar o volver a iniciar sesión. La repetición HTTP idempotente con acceso inactivo se cubre además en el ejecutor aislado.
9. Dejar vencer o revocar la sesión mientras se confirma una acción. Si falla también la renovación, completar el re-login/2FA: debe volver a esa invitación y pedir nuevamente la acción explícita, sin repetir el POST automáticamente.
10. Revisar que el documento de login y el de ambas rutas de cuidado tengan Referrer-Policy: no-referrer en Network. Al navegar desde la barra lateral, comprobar también la metadata referrer=no-referrer del documento. El servidor de producción temporal ya se verificó por HTTP; esto no reemplaza la revisión visual manual.

## Registro de resultados
Por cada caso: versión, alias de cuenta/perfil, pasos, UUID, HTTP esperado/obtenido, resultado visible, persistencia tras recarga y evidencia saneada. Un defecto por diferencia. Separar aprobado, fallido y no ejecutado; no dar por ejecutados manualmente los casos por haber pasado las pruebas automatizadas.
