# WEB-CUI-02 — Responder invitaciones desde el correo

## Objetivo y decisiones
Completar la entrada desde correo, manteniendo la bandeja como vía disponible sin correo. Conservar returnTo durante login, 2FA, cambio de cuenta y sesión vencida. Solo rutas internas permitidas y normalizadas, sin redirecciones externas ni bucles a login. Mantener 403 distinto de 404. Consultar el detalle autenticado antes de ofrecer acciones; aceptar/rechazar siempre requiere intervención explícita.

## Arquitectura y fases
1. Centralizar validación/construcción de destinos en lib/auth/navegacion-auth.ts. La URL mantiene el destino; el body de autenticación no cambia.
2. Agregar consultarInvitacion(id, signal). Una entrada compartida por ambas rutas lee invitacionId. Detalle separado de la bandeja y con cancelación de lecturas; la cuenta y el UUID delimitan su estado.
3. Reutilizar gestión y confirmaciones. Tras aceptar/rechazar, recargar /me y /mascotas incluso sin cambios de vínculos. No repetir POST por error de lectura ni conceder permisos a partir del estado ACEPTADA de la invitación.
4. Mostrar 403 con opción de cambiar cuenta; 404 específico; 200 EXPIRADA/CANCELADA/RECHAZADA/ACEPTADA informativo. 409/410 en acción refresca el estado sin éxito falso. Respetar acceso histórico inactivo en idempotencia.
5. Configurar Referrer-Policy: no-referrer en login y las dos rutas de cuidado. Probar formularios, navegación, API real del front y cliente HTTP con Vitest; complementar reglas con backend aislado. Sumar regresiones a CI y actualizar QA manual.

## Verificación del backend y alcance
La revisión de AuthService, VerificacionDosFactoresService y JwtFilter confirma que registro/login solo entregan preautenticación; la sesión protegida exige código por correo y preauth no autoriza recursos. No modificar backend, contratos de errores ni autenticación. No incluye reenviar o cambiar perfiles. La aceptación histórica puede devolver un acceso revocado: el vínculo activo actual, no la invitación, determina permisos.

## Estado de implementación
Implementado y comprobado. Evidencias y límites de validación: [web-cui-02-2026-12-08.md](testing/web-cui-02-2026-12-08.md). Recorrido manual actualizado y validado por Esteban para cerrar WEB-CUI-01/02. La entrega se publica en su rama propia de cuidado compartido, sin merge a frontend.
