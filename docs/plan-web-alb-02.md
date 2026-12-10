# WEB-ALB-02 — Nombre de álbum Unicode

## Objetivo
Validar el nombre obligatorio de alta y edición con un máximo de 150 puntos de código Unicode, sin truncar ni alterar permisos.

## Decisiones
- Quitar `maxLength`: mide unidades UTF-16 y recorta emojis antes del límite del contrato.
- Contar con `Array.from(nombre).length` sobre el texto ingresado; mantener el recorte de espacios al enviar que ya usa el formulario. No normalizar Unicode ni recortar el nombre para hacerlo caber.
- Reutilizar el formulario compartido y el manejo existente de errores. El borrador se conserva; la lista y el detalle solo cambian después del éxito del servidor.
- Mantener POST/PUT, `mascotaId` en el body y los permisos de propietario Premium. Sin cambios de backend.

## Fases y verificación
1. Revisar formulario, API, controladores, permisos y contrato `docs/albumes_premium.md` del backend.
2. Corregir el límite y reemplazar la prueba anterior que esperaba truncamiento.
3. Probar alta/edición con 150 y 151 puntos (ASCII, tildes y emojis), texto descompuesto, error JSON sin detalles, conservación y reintento.
4. Incorporar las regresiones al manifiesto de CI y ejecutar suite web, verificador, tipos y lint.

## Alcance de las pruebas
Las pruebas automatizadas usan formularios reales y transporte HTTP controlado. No sustituyen QA con una cuenta propietaria Premium y backend real; no se modifican cuentas existentes.

## Resultado automatizado
- Suite web con `FRONTEND_BACKEND_DIR` correcto: 686 aprobadas, 9 omisiones previas, 0 fallos (56 archivos).
- 18 regresiones nuevas aprobadas; manifiesto obligatorio de CI: 145/145 en 15 archivos.
- `npm run check:web`: tipos y lint aprobados.
- `git diff --check`: aprobado.
- La primera ejecución completa usó por defecto otra copia antigua del backend; se corrigió la variable de entorno y se repitió la suite completa. No se cambian los contratos para acomodar esa copia.
- QA con backend real pendiente. No se hicieron commit ni publicación.
