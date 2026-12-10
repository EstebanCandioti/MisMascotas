# QA-CLI-01 — Historial clínico

## Alcance y resultado HTTP real
Siete escenarios aprobados con 125 solicitudes HTTP reales (8 de diciembre de 2026): 93 respuestas 200, 15 respuestas 201, 5 rechazos 403, 8 rechazos 400, 2 bajas 204 y 2 consultas posteriores 404. Todos coinciden con lo esperado.

Los recorridos de interfaz se prueban por separado con Vitest/React Testing Library y HTTP controlado. No se declara un recorrido de navegador conectado al backend.

## Casos verificados
| ID | Caso | Resultado |
|---|---|---|
| R01 | Propietario registra PESO, VACUNA y CONSULTA_VETERINARIA; UUID, mascota, autoría y campos coinciden en listado y detalle. | Aprobado |
| R02 | Familia registra los tres tipos y conserva identidad de actor y mascota, con datos íntegros. | Aprobado |
| R03 | Propietario, Familia y Cuidador consultan listado, detalle y los tres filtros tipo; no se mezclan eventos de otra mascota. | Aprobado |
| R04 | Cuidador no registra ninguno de los tres tipos ni edita/elimina: cinco 403/ACCESO_DENEGADO. Tras cada rechazo, los eventos anteriores permanecen idénticos. | Aprobado |
| R05 | Peso 0.01 y 300 admitidos; 0, -1 y 300.01 rechazados con 400/ERROR_VALIDACION, sin altas. | Aprobado |
| R06 | Fecha ausente en los tres tipos, vacuna sin nombre y consulta sin motivo: cinco 400/ERROR_VALIDACION con mensaje, sin altas. | Aprobado |
| R07 | Propietario y Familia editan y eliminan eventos: PUT 200, DELETE 204 sin cuerpo, sin evento en listado y detalle 404. | Aprobado |

## Fechas
Los instantes de las tres muestras equivalen al 30/11/2026 de Argentina: Peso 23:30 (01/12 02:30Z), Vacuna 00:15 (30/11 03:15Z) y Consulta 12:00 (30/11 15:00Z). Se comparó el instante devuelto y su día argentino. La precisión de creadoEn admite únicamente el redondeo de PostgreSQL a microsegundos; los demás campos son exactos.

## Entorno y evidencia
- Backend y base: imágenes locales f0503a4e41bf105a884c4205d014cad6e6132c2f. Web base c8281f2 con cambios locales de este ticket.
- Ejecución aislada cd379e44372b: red, volumen, PostgreSQL, backend y Mailpit propios; puertos temporales locales. Cuatro cuentas registradas mediante HTTP y 2FA Mailpit; vínculos Familia/Cuidador aceptados por API. La cuenta Premium preparada por el entorno común no se utiliza para simular permisos clínicos.
- Evidencia saneada: [qa-cli-01-2026-12-08.json](evidencias/qa-cli-01-2026-12-08.json), con UUID, versiones de imágenes, rutas, cuerpos clínicos y HTTP esperado/obtenido. Autenticación sin cuerpos ni cabeceras; no se guardan contraseñas, 2FA ni tokens.
- Limpieza completada y ausencia de recursos etiquetados confirmada. Contenedores habituales conservan los mismos IDs y puertos 8080/8025. Sin cambios en la base habitual ni llamadas a pagos reales.
- Reproducción desde frontend-web: `python -B scripts/verificar-historial-aislado.py`. Reutiliza la preparación/limpieza del verificador de mascotas y ejecuta exclusivamente R01-R07. Requiere las imágenes ya disponibles; no descarga ni actualiza el entorno habitual.

No se encontraron defectos funcionales en los escenarios ejecutados. Las correcciones de selectores de pruebas y la adaptación a presentación regional AM/PM corresponden al test, sin modificaciones de producción.


## Verificación frontend complementaria
Los doce casos nuevos de UI aprobaron con componentes y cliente HTTP reales y respuestas controladas. Suite completa: 711 aprobadas, 9 omisiones previas, 0 fallos. Tipos/lint y las 170 regresiones obligatorias de CI aprobaron. Se confirmó además la regresión del verificador Docker original de mascotas (9/9) tras reutilizar su preparación y limpieza. No se modificó producción ni se hicieron commit/push.
