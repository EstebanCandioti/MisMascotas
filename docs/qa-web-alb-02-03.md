# QA de álbumes de varias mascotas y recuerdos

## Preparación y versiones
Usar cuentas descartables: propietario Premium con un perro y un gato activos, propietario ajeno, Familia y Cuidador con invitaciones aceptadas. Usar fotos ficticias por URL. Este recorrido modifica y elimina las mascotas creadas para QA.

Backend: rama `feature/albumes-multiples-mascotas`, commit `0a650d7bdda2913e20f807f319ea74de4f02460c`. Web: `correcciones/frontend-albumes-multiples`; registrar `git rev-parse HEAD` al probar. La CI web fija ese contrato. Publicar el backend antes de ejecutar remotamente la CI web; el commit todavía es local.

El hook preexistente de post-commit actualizó el QA local al backend indicado, realizó un respaldo y verificó el mismo volumen PostgreSQL, Flyway 16 y ambos servicios saludables. No se restableció el seed.

## Crear y editar desde formularios
1. Entrar con el propietario Premium, ir a Álbumes y crear un álbum con las dos mascotas seleccionadas. Esperar un único `POST /albumes` con `mascotaIds` y 201.
2. Confirmar una única tarjeta con ambos nombres. Filtrar por perro y luego por gato: ambos filtros muestran ese mismo álbum. Nunca se incluyen mascotas de otras cuentas en las casillas de alta.
3. Deseleccionar todas las mascotas en otra alta: el formulario avisa y no envía. Seleccionar una permite continuar.
4. Editar nombre y descripción: las asociaciones aparecen como lectura; el `PUT /albumes/{id}` contiene solo esos dos campos. No se ofrece reasignar mascotas.
5. Probar nombres de 150 y 151 puntos de código con texto simple, á y 🐾. 150 conserva el texto completo; 151 muestra error sin truncarlo ni enviar. Si el servidor rechaza, conservar nombre, descripción y casillas y permitir corregir/reintentar.
6. Un doble clic mientras se guarda no duplica el alta. Un fallo de la recarga posterior a un 201 no debe anunciar que falló la creación.

## Conservar y encontrar recuerdos
1. Agregar una foto ficticia. Eliminar una de las dos mascotas desde su ficha. No eliminar el álbum.
2. Volver a Álbumes y recargar: aparece una tarjeta con ambos nombres; la mascota borrada tiene etiqueta Recuerdos. Su ficha da 404.
3. Abrir el álbum: foto y metadatos siguen disponibles; Premium puede editar texto y agregar fotos.
4. Eliminar también la segunda mascota. Repetir la consulta con cero mascotas activas: no se exige crear una mascota para ver los recuerdos.
5. Cerrar sesión e ingresar nuevamente. Entrar desde Álbumes sin pegar UUID: `GET /albumes` descubre el recuerdo y permite abrirlo.

## Acceso compartido y planes
1. Familia y Cuidador consultan el álbum y sus fotos después del borrado de las mascotas. Aunque sean Premium, no ven acciones de editar, agregar foto ni eliminar.
2. Con el detalle/visor abiertos en otra sesión, revocar el vínculo Familia desde el propietario y abandonar el vínculo Cuidador desde la cuenta invitada. Recuperar foco/reconsultar: desaparecen recuerdos y visor; los GET directos devuelven 403. Otra cuenta ajena mantiene `GET /albumes` en [] y no obtiene el detalle.
3. Preparar al propietario como Free/vencido en QA: conserva consulta y eliminación del álbum/fotos. Editar/agregar fotos exigen Premium. El plan del invitado no limita su lectura vigente.
4. Con una lectura lenta, navegar de un álbum a otro o cerrar el visor: la respuesta anterior no reemplaza lo actual. Un 403/404 de detalle oculta fotos aunque su consulta paralela haya respondido 200.
5. Probar desconexión después de una lectura confirmada: se muestra el error y Reintentar; no se anuncia revocación sin una respuesta que la confirme.

## Evidencia y límites
Registrar versión, UUID ficticios, pasos, esperado/obtenido, HTTP y captura; no guardar Bearer, refresh ni códigos 2FA. Separar cada defecto encontrado.

Las pruebas automatizadas cubren formularios reales con Vitest/Testing Library, cliente HTTP, contratos Java/TypeScript y contextos. Las integraciones backend usan PostgreSQL exclusivo. Además se ejecutó un servidor JAR aislado por HTTP real y se verificaron 75 respuestas esperadas, incluyendo login nuevo, ambas mascotas eliminadas, Familia/Cuidador, revocación/salida y Free. No confundir estas pruebas con una revisión visual manual en navegador: ese recorrido queda disponible para Esteban.
