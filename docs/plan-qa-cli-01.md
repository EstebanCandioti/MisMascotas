# QA-CLI-01 — Historial clínico

## Objetivo y alcance
Verificar Peso, Vacuna y Consulta veterinaria con formularios/pantallas reales en Vitest y Testing Library, HTTP simulado, y complementar las reglas del servidor por HTTP real en Docker aislado. No incluye recordatorios ni cambios de backend. Rama de trabajo: `correcciones/frontend-mascotas-albumes-historial`, base `c8281f2`.

## Revisión inicial
El cliente HTTP ya dispone de POST/GET por mascota, GET/PUT/DELETE por evento y filtro tipo. El formulario distingue las claves PESO/VACUNA/CONSULTA_VETERINARIA de sus etiquetas, exige fecha/hora y campos clínicos; las pruebas existentes cubren campos vacíos, pesos fuera de rango y 0.01/300. El hook agrega solo la respuesta confirmada y refresca la mascota tras Peso. Los permisos existentes permiten gestión a propietario/Familia y lectura a Cuidador.

## Tareas técnicas y aceptación
1. Integrar las pruebas de UI con ClinicalHistory, formularios, detalle, useClinicalEvents, usePets y cliente reales. Solo simular identidad/vínculos y HTTP. No invocar onSave directamente ni inyectar formularios artificiales.
2. Probar tres altas por propietario y Familia, ruta/cuerpo/201, UUID, mascotaId, listado y detalle. Fecha argentina del 30/11/2026: Peso 23:30 equivale al 01/12/2026 02:30Z; Vacuna 00:15 equivale a 03:15Z; Consulta 12:00 equivale a 15:00Z. Al leer y abrir edición deben conservar día/hora elegidos. La suite usa TZ Argentina como la configuración existente.
3. Probar filtros de los tres tipos, sin datos de otra mascota. Cuidador consulta listado/detalle/filtros y no ve acciones de registrar/editar/eliminar.
4. Probar POST rechazado 400/403/500: mensaje, borrador y lista confirmada conservados, reintento sin éxito ficticio. Reutilizar validaciones previas; no duplicar pruebas de entradas por debajo de la capa del formulario.
5. Dado que existe edición/baja, probar PUT 200 y DELETE 204 mediante UI para propietario/Familia, con recarga sin resucitar el evento eliminado.
6. Verificar backend real en recursos temporales: altas de los tres tipos por propietario/Familia; consulta y filtros por los tres perfiles; rechazo de registro/edición/baja para Cuidador; límites Peso y campos/fecha obligatorios, manteniendo exactamente los eventos previos tras rechazos. Registrar una incidencia separada por cada defecto reproducido, sin ampliar cambios sin evidencia.
7. Exigir las regresiones nuevas en el manifiesto actual de CI; suite completa, verificador, tipos y lint aprobados. Guardar evidencia saneada y retirar recursos Docker propios, conservando el entorno habitual.

## Matriz UI propuesta
- U01: Propietario/Familia × PESO/VACUNA/CONSULTA_VETERINARIA: seis escenarios de alta, filtro, detalle y reapertura del formulario conservando fecha y datos.
- U02: Cuidador consulta los tres tipos y no tiene acciones de escritura.
- U03: 400/403/500 al registrar: tres escenarios con datos conservados, sin evento nuevo y con reintento.
- U04: Propietario/Familia: dos escenarios de edición, eliminación y lectura posterior sin evento.

## Matriz HTTP real propuesta
- R01: propietario registra tres tipos; listado, detalle y campos coinciden.
- R02: Familia registra tres tipos, conservando autoría real y mascota; listado/detalle correctos.
- R03: Propietario/Familia/Cuidador consultan y filtran por los tres valores de contrato.
- R04: Cuidador intenta POST por los tres tipos, PUT y DELETE: 403/ACCESO_DENEGADO, sin registros ni modificaciones.
- R05: Peso 0.01 y 300 aceptados; 0/negativo/300.01 rechazados con 400, sin alta.
- R06: fecha ausente, vacuna sin nombre y consulta sin motivo rechazadas con 400, sin alta.
- R07: propietario y Familia editan y eliminan; PUT 200, DELETE 204; listado y detalle posteriores coherentes.

## Evidencia y límites
Las simulaciones validan el front, no las reglas reales del servidor. HTTP real complementa esa cobertura, sin declarar ejecutado un navegador conectado al entorno. Usar cuatro cuentas registradas con 2FA Mailpit, vínculos aceptados por API, datos ficticios y puertos/volumen/red aislados. No guardar tokens, contraseñas, 2FA ni Authorization. No hacer commit ni push sin instrucción.


## Resultado final — 8 de diciembre de 2026
- Doce escenarios UI nuevos aprobados en `frontend-web/tests/eventos-clinicos/historial-formulario-http.test.tsx`, con componentes, hooks y cliente HTTP reales; entradas y clics mediante Testing Library.
- Suite completa: 711 aprobadas, 9 omisiones previas, 0 fallos (720 casos, 58 archivos). Tipos y lint aprobados.
- CI: 170/170 regresiones requeridas en 17 archivos, incluidas las doce nuevas. Control negativo aprobado: una regresión clínica omitida hace fallar el verificador.
- Backend real: R01-R07 aprobados, 125 solicitudes con estado esperado igual al obtenido. Evidencia: [qa-cli-01-aislado-2026-12-08.md](testing/qa-cli-01-aislado-2026-12-08.md) y `docs/testing/evidencias/qa-cli-01-2026-12-08.json`.
- El entorno común de Docker admite ahora una función de escenarios opcional. El nuevo comando clínico reutiliza únicamente preparación, autenticación y limpieza. Se repitió el comando original de mascotas: 9/9 aprobado, ejecución 74558374e81b; evidencia local `.vitest/qa-mas-aislado/74558374e81b/resultado.json`.
- Todos los recursos temporales retirados, contenedores habituales conservados. No se detectaron defectos funcionales ni se modificó producción. Sin recordatorios, cambios de backend, commit o publicación.
