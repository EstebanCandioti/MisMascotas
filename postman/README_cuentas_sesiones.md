# Prueba manual de cuentas y sesiones

1. Actualizar QA con el flujo local de commits, o usar la imagen del backend que incluya SES-07. Deben estar saludables backend, PostgreSQL y Mailpit.
2. Importar `MisMascotas Cuentas y Sesiones.postman_collection.json` y seleccionar el entorno `MisMascotas Local`.
3. Verificar `baseUrl` (habitualmente `http://localhost:8080`) y `mailpitUrl` (`http://localhost:8025`). No completar email, contraseña, código ni tokens.
4. Ejecutar la colección completa en Runner. Crea dos cuentas sintéticas, obtiene sus códigos desde Mailpit, abre dos sesiones para A, desactiva A y comprueba que sus credenciales dejan de servir. B conserva acceso y puede renovar su refresh; al final también se desactiva B.
5. Si falla la preparación, la colección se detiene. Revisar el paso inicial fallido antes de ejecutar solicitudes posteriores por separado.

Las variables `ses07*` pertenecen a la corrida y prevalecen sobre valores viejos del entorno. La colección no reemplaza las credenciales personales guardadas en `MisMascotas Local` y no borra mensajes ajenos de Mailpit. Las cuentas creadas quedan desactivadas mediante borrado lógico, para conservar la evidencia.

La colección prueba cuentas sin mandatos de MP. Los casos de cancelación remota, sus fallos, la recuperación, la reactivación por preparación SQL y las carreras se verifican en las pruebas automáticas con PostgreSQL real. No se agrega un endpoint de reactivación para facilitar QA.

## Ejecución verificada

El 1 de diciembre de 2026 se ejecutó con Newman 6.2.1 contra QA con el backend `0fedae2`: las 27 solicitudes y 47 aserciones pasaron. La comprobación posterior en PostgreSQL confirmó ambas cuentas inactivas, versión 1, todos sus refresh revocados y una auditoría de desactivación procesada por cuenta. Backend, DB y Mailpit quedaron saludables, con el volumen y los datos anteriores conservados.
