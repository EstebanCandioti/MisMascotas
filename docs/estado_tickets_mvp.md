# Estado de los tickets del equipo — MVP web

Actualizado el 10 de diciembre de 2026. Este listado actualiza el estado de los diez PDF; los PDF conservan su contenido original.

## Cómo leer los estados

- **Cerrado:** Esteban confirmó que el trabajo está terminado.
- **Implementado; falta QA:** el código está integrado, pero no se registra el cierre de todos los casos del ticket con el backend real.
- **Parcial:** existe parte de la solución y se indican los puntos pendientes.
- **Pendiente:** falta la implementación o la entrega indicada.
- **Por confirmar:** puede haberse realizado fuera del repositorio; falta confirmación del equipo.

## Estado por PDF y ticket

| PDF | Ticket | Estado | Qué queda |
| --- | --- | --- | --- |
| 01 — Sesión y acceso | WEB-AUT-01 | Cerrado | Sin pendientes registrados; confirmado por Esteban. |
| 01 — Sesión y acceso | WEB-AUT-02 | Cerrado | Sin pendientes registrados; confirmado por Esteban. |
| 02 — Pagos y Premium | WEB-PAG-01 | Pendiente | Integrar contratación y checkout; acreditar Premium mediante el estado del backend. |
| 02 — Pagos y Premium | WEB-PAG-02 | Pendiente | Mostrar suscripción y cobertura; permitir cancelar la renovación. |
| 03 — Cuidado compartido | WEB-CUI-01 | Cerrado | Invitación, bandeja y cupo integrados en frontend. |
| 03 — Cuidado compartido | WEB-CUI-02 | Cerrado | Aceptación/rechazo y enlace del correo con retorno después de login/2FA integrados. |
| 03 — Cuidado compartido | WEB-CUI-03 | Cerrado | Revocación y salida integradas. |
| 04 — Álbumes, fotos y badges | WEB-ALB-01 | Implementado; falta QA | Cerrar la matriz con cuentas Free, Premium y vencida. Incluye los avisos y la recarga del listado de Santiago. |
| 04 — Álbumes, fotos y badges | WEB-FOT-01 | Implementado; falta QA | Confirmar carga por URL, lectura compartida y eliminación tras vencer Premium. |
| 04 — Álbumes, fotos y badges | WEB-MAS-01 | Implementado; falta QA | Confirmar conservación, cambio y retiro de la imagen de mascota, incluidos avatares y permisos. |
| 04 — Álbumes, fotos y badges | WEB-BAD-01 | Pendiente | Integrar lectura, alta y eliminación; probar el cupo de tres y los permisos. El backend está terminado. |
| 05 — Descarga PDF | WEB-PDF-01 | Parcial | Existe descarga en el diálogo de eliminación de mascota. Cerrar la descarga y apertura del PDF real; revisar las diferencias con el ticket sobre Content-Type y nombre del archivo antes de cerrarlo. |
| 06 — QA mascotas e historial | QA-MAS-01 | Cerrado | Confirmado por Esteban el 08/12/2026. |
| 06 — QA mascotas e historial | QA-CLI-01 | Cerrado | Confirmado por Esteban el 08/12/2026. |
| 07 — Distribución QA | REL-02 | Pendiente | Publicar la imagen web actual e identificar las imágenes de la versión candidata. Backend y DB ya tienen imágenes publicadas. |
| 07 — Distribución QA | REL-03 | Pendiente | Actualizar Compose, configuración de ejemplo, instrucciones y ZIP con las versiones verificadas. |
| 07 — Distribución QA | QA-ENV-01 | Pendiente | Probar una instalación nueva de ese paquete. |
| 07 — Distribución QA | QA-ENV-02 | Pendiente | Probar actualización con migraciones y conservación de datos. |
| 08 — Presentación y demo | DEM-01 | Por confirmar | Confirmar cuentas, roles y datos de la demostración. |
| 08 — Presentación y demo | DEM-02 | Por confirmar | Confirmar ensayo y alternativa para pagos sin conexión al proveedor. |
| 09 — Nombre y recuerdos | WEB-ALB-02 | Implementado; falta QA | Validación de 150 puntos de código Unicode sin truncamiento integrada; falta el recorrido con backend real indicado en el plan. |
| 09 — Nombre y recuerdos | WEB-ALB-03 | Implementado y probado automáticamente; QA visual pendiente | Descubrimiento global, varias mascotas propias y recuerdos tras borrar, recargar o iniciar otra sesión. Ver `qa-web-alb-02-03.md`; publicación de ambas ramas pendiente. |
| 10 — Desactivación | WEB-AUT-03 | Cerrado | Decisión de alcance confirmada por Esteban. |
| 10 — Desactivación | WEB-AUT-04 | Cerrado | Integración confirmada por Esteban. |

## Integración del 10/12/2026

Se integró `correcciones/frontend-cuidado-compartido` hasta `43c9301` sobre `frontend`, que ya incluía `c8527de` de Santiago. No se sustituyó una rama por la otra: se conservaron los cambios de ambas.

- Cuidado compartido: cierre confirmado por Esteban el 09/12/2026; ahora también integrado en la rama de entrega `frontend`.
- WEB-ALB-02: implementación y pruebas automatizadas de nombres Unicode, procedentes de `c8281f2`. Su plan mantiene pendiente QA con backend real.
- PDF 06: se integraron también sus pruebas y evidencias existentes. El cierre ya había sido confirmado por Esteban.
- No se implementaron badges ni se publicó una imagen Docker web nueva con esta integración.

## Evidencias y límites

- [Plan y pruebas de nombres Unicode](plan-web-alb-02.md).
- [Cuidado compartido: gestión](testing/web-cui-01-2026-12-08.md).
- [Cuidado compartido: enlaces y respuesta](testing/web-cui-02-2026-12-08.md).
- [QA de mascotas](testing/qa-mas-01-aislado-2026-12-08.md).
- [QA de historial clínico](testing/qa-cli-01-aislado-2026-12-08.md).

Las evidencias anteriores pertenecen a sus ejecuciones originales.

### Comprobaciones de esta integración

- TypeScript y ESLint: aprobados.
- Regresión web con componentes y transporte HTTP controlado: aprobada, con las omisiones previas conservadas. Incluye invitación y cupo, aceptación/rechazo, revocación/salida, retorno tras login y 2FA, permisos, lecturas tardías y errores sin cambios ficticios en pantalla. No se agregaron omisiones.
- Álbumes: aprobados los casos de nombre Unicode de 150/151 puntos, conservación del borrador tras rechazo, permisos Premium y actualización del listado después de un guardado o borrado confirmado.
- Autenticación existente: aprobados reenvío sin contraseña, intentos restantes y espera informada por el backend.
- Compilación de producción en Windows: aprobada.
- Sin nueva ejecución de Postman, PostgreSQL ni recorrido manual contra QA en esta integración. CI vuelve a comprobar el commit publicado.

El desarrollo del backend sigue cerrado para el MVP salvo devoluciones concretas de QA. Recordatorios web, mobile, S3 y rate limiting siguen fuera de este alcance. Este listado corresponde a los PDF del equipo y no reemplaza los contratos del backend.
