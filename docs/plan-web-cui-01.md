# WEB-CUI-01 — Invitaciones y administración del cuidado compartido

## Alcance acordado
Dos secciones: personas que cuidan conmigo y cuidados compartidos conmigo. Incluye invitación por diálogo, estados, cupo, aceptación, rechazo, cancelación de pendientes, revocación y salida con confirmación. No incluye reenvío ni cambio de perfil. Los perfiles Familia y Cuidador pertenecen al vínculo, no al JWT. El vínculo abarca las mascotas del propietario.

## Arquitectura
Reutilizar api-client y el contexto existente. Conservar la bandeja completa y derivar los vínculos para permisos sin otra consulta paralela. API contiene HTTP; un hook de gestión coordina operaciones; formularios y pantalla presentan datos. Una respuesta confirmada puede actualizar invitaciones/vínculos; el cupo siempre se consulta al servidor, sin contadores inventados. Invalidar lecturas anteriores a una escritura para impedir que reemplacen su resultado.

## Interfaz y errores
Free muestra ocupados/disponibles; Premium admite null y muestra sin límite. Sin cupo, deshabilitar Invitar. Email obligatorio y válido; el servidor verifica cuenta existente/activa. Un 404 por email inventado conserva borrador y no agrega éxito. Un 409 conserva datos y mensaje. Bloquear envíos duplicados. Tras 201, único aviso de invitación enviada y recarga de fondo; si falla, conservar datos sin otro aviso y mantener envío bloqueado hasta actualizar cupo. No reintentar escrituras automáticamente. Confirmar quitar acceso, salir, rechazar y cancelar.

## Pruebas y cierre
Vitest y Testing Library sobre pantalla, diálogo, contexto y cliente HTTP reales con fetch controlado. Verificar perfiles, payload, Bearer, estados, cupos, errores, doble envío, respuesta tardía y actualización de permisos. Añadir suite al descubrimiento y casos obligatorios de CI. Complementar con HTTP real aislado si se ejecuta; no confundir simulación HTTP con validación del backend. Registrar alcance y evidencia de comprobaciones.
