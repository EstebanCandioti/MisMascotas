# QA-MAS-01 — Verificación HTTP en entorno aislado

## Resultado y alcance
Verificación del 8 de diciembre de 2026: **9/9 casos aprobados**, 72 solicitudes HTTP reales con estado obtenido igual al esperado. Complementa los 13 casos de UI de Vitest/React Testing Library ya aprobados; no constituye una ejecución de navegador contra este entorno.

No se encontraron defectos funcionales en los escenarios ejecutados. La cobertura acordada de formularios con HTTP simulado más reglas del servidor con HTTP real queda verificada. Si se requiere adicionalmente un recorrido completo de navegador con backend conectado, no se lo debe presentar como ejecutado.

## Versiones y aislamiento
- Web: `frontend`, base `dcad916b0f6f7bcf57a8ba3469edab96f69db7c9`, con cambios locales de pruebas de QA-MAS-01 y WEB-ALB-02. El inventario exacto se registra en el JSON.
- Backend y base QA: imágenes locales etiquetadas con `f0503a4e41bf105a884c4205d014cad6e6132c2f`; los IDs de imagen y las migraciones se registran en la evidencia.
- Ejecución: `b4e2fb5fdebe`. Red, volumen, PostgreSQL, backend y Mailpit propios; puertos aleatorios limitados a `127.0.0.1`.
- Cuatro cuentas exclusivas registradas por HTTP, con verificación 2FA real entregada a Mailpit aislado. Premium preparado mediante la excepción manual en esa base temporal, sin cobros ni Mercado Pago real.
- Los contenedores habituales conservaron sus IDs y puertos `8080/8025`. No se reutilizaron sus volúmenes ni se modificaron sus cuentas.
- Limpieza terminada: no quedaron contenedores, volúmenes ni redes con la etiqueta de esta verificación.

## Casos ejecutados

| Caso | Comprobación | Resultado |
|---|---|---|
| Q01 | Alta mínima POST 201, UUID real, GET listado/detalle 200, renombrado PUT 200, DELETE 204 sin cuerpo; GET posterior sin mascota y detalle 404/RECURSO_NO_ENCONTRADO. | Aprobado |
| Q02 | Mascota con raza, nacimiento aproximado, peso, notas e imagen: renombrar sin enviar fotoPerfil/cambioImagen conserva los demás campos y la foto al volver a consultar. | Aprobado |
| Q03 | Mascota con edad aproximada, unidad y avatar: renombrar conserva edad, raza, peso, notas y avatar. | Aprobado |
| Q04 | Free con cinco propias activas: sexta rechazada con 409/LIMITE_MASCOTAS_ALCANZADO; las cinco anteriores permanecen intactas. | Aprobado |
| Q05 | Free con cuatro propias y seis compartidas: quinta propia 201; sexta propia 409. El listado conserva propietarioId y las compartidas no consumen cupo. | Aprobado |
| Q06 | Eliminar una propia Free al límite devuelve 204 y habilita un reemplazo con 201; listado conserva cinco activas y la eliminada devuelve 404. | Aprobado |
| Q07 | Propietario Premium crea seis propias activas y las consulta completas. | Aprobado |
| Q08 | Familia acepta vínculo real, consulta compartidas y su detalle; PUT y DELETE ajenos devuelven 403/ACCESO_DENEGADO. Tras cada rechazo, lectura del propietario confirma datos y existencia sin cambios. | Aprobado |
| Q09 | Mismas verificaciones con Cuidador. | Aprobado |

Distribución HTTP: 42 respuestas 200, 20 respuestas 201, 2 respuestas 204, 2 respuestas 404, 2 respuestas 409 y 4 respuestas 403. Todas fueron esperadas.

## Evidencia y reproducción
- Evidencia versionable y saneada: [qa-mas-01-2026-12-08.json](evidencias/qa-mas-01-2026-12-08.json). Incluye casos, UUID, cuerpos de mascotas, rutas y HTTP esperado/obtenido. No incluye contraseñas, códigos 2FA, tokens ni cabeceras Authorization.
- Verificador reproducible: `frontend-web/scripts/verificar-mascotas-aislado.py`, biblioteca estándar de Python y Docker Desktop. Crea recursos con etiqueta exclusiva y valida esa etiqueta antes de eliminarlos en finally.
- Ejecutar desde `frontend-web`: `python -B scripts/verificar-mascotas-aislado.py`. Requiere las imágenes indicadas; no las descarga ni actualiza automáticamente. Admite `--imagen-backend`, `--imagen-db` y `--salida`.
- Los informes locales viven bajo `.vitest/qa-mas-aislado`, ignorado por Git. Esta verificación Docker es independiente de la suite UI habitual de la pipeline; no se agrega un job Docker implícito.

## Ajuste de la primera ejecución
La primera corrida se detuvo al comparar literalmente `creadoEn` del POST con el GET: Java devuelve nanosegundos y PostgreSQL redondea a microsegundos. Los demás campos coincidían. Se ajustó únicamente esa comparación a una tolerancia máxima de un microsegundo, con tipos y campos restantes exactos, y se repitió toda la matriz. No se modificaron producción ni backend para acomodar el test. Ambas corridas retiraron sus recursos temporales.
