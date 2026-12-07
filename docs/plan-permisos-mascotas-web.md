# Plan técnico: permisos por mascota en frontend web

## 1. Objetivo y alcance

Centralizar el cálculo de permisos y aplicarlo a mascotas, eventos clínicos, recordatorios, álbumes y fotos. La interfaz debe ofrecer únicamente acciones permitidas para la mascota concreta, sin impedir consultas autorizadas ni confundir Familiar con Cuidador.

Estado actualizado al 2026-12-07: desarrollo y automatización implementados; QA manual postergado por decisión de Esteban. Ver el informe de ejecución al final. El detalle de tareas conserva los criterios originales de aceptación. La corrección previa del detalle de mascota ya restringe edición y eliminación al dueño; se reutilizará y migrará al mecanismo común.

Alcance: frontend-web. No incluye cambios del backend, frontend-native, gestión completa de invitaciones, una nueva pantalla de cuidado compartido, badges sin interfaz existente ni los otros seis errores que se están revisando por separado. No requiere una migración de base de datos ni ampliar Pet.

## 2. Evidencia y contratos revisados

- Frontend: components/layout/authenticated-shell.tsx; features/pets/types.ts; components/screens/pet-detail-view.tsx; formularios y detalles de eventos, recordatorios, álbumes y fotos.
- Backend canónico: D:/AAAIES/PP 2/backend/src/main/java/com/MisMascotas/backend.
- Contrato y reglas: D:/AAAIES/PP 2/docs/cuidado_compartido.md y cuidado_compartido_api.md; DTO/CuidadoCompartidoDTO.java; Controller/CuidadoCompartidoController.java; Entity/PerfilCompartido.java; Service/AccesoMascotaService.java, RecordatorioService.java, AlbumService.java y FotoService.java.
- GET /cuidado-compartido/me no recibe body ni usuarioId. Utiliza el cliente API existente con la sesión autenticada.
- La respuesta Bandeja contiene invitacionesEnviadas, invitacionesRecibidas, accesosOtorgados, cuidadosRecibidos y cupo. Los permisos del invitado se derivan de cuidadosRecibidos, no de invitaciones pendientes ni de accesosOtorgados.
- AccesoDetalle informa idAcceso, propietarioId, nombrePropietario, invitadoId, nombreInvitado, emailInvitado, perfil, activo y fechaIngreso. El enum del servidor usa exactamente Familia y Cuidador; se normaliza en la frontera del módulo.
- Pet ya tiene propietarioId. ReminderResponse ya tiene puedeConfirmar, idOcurrencia y fechaProgramada.
- Usuario no tiene un rol global de cuidado compartido. El vínculo es entre propietario e invitado y comprende todas las mascotas del propietario.

## 3. Reglas funcionales verificables

| Acción | Propietario | Familiar | Cuidador | Sin acceso |
|---|---|---|---|---|
| Consultar mascota, historial y multimedia accesibles | Sí | Sí | Sí | No |
| Editar perfil o eliminar mascota | Sí | No | No | No |
| Elegir avatar o quitar imagen | Sí | No | No | No |
| Asignar o reemplazar foto de perfil | Con Premium | No | No | No |
| Crear, editar y eliminar eventos clínicos | Sí | Sí | No | No |
| Crear, editar, eliminar o cambiar estado de recordatorios | Sí | Sí | No | No |
| Confirmar recordatorio | Según puedeConfirmar del servidor | Según puedeConfirmar | Según puedeConfirmar | No |
| Desconfirmar recordatorio | Sí | Sí | No | No |
| Crear o editar álbum y agregar foto | Con Premium | No | No | No |
| Eliminar álbum o foto | Sí, incluso sin Premium | No | No | No |

Reglas complementarias:

1. Conservar una foto existente no exige Premium. Conservar imagen no es reemplazarla. Avatar y quitar imagen siguen disponibles para el dueño Free.
2. puedeConfirmar no concede permiso de desconfirmación. La confirmación usa la ocurrencia concreta cuando corresponda, sin sustituirla por la serie.
3. La creación de mascotas propias continúa usando las reglas actuales de alta y cupo; no depende del rol del usuario sobre una mascota ajena.
4. El permiso de consultar no sustituye la autorización del GET. Una respuesta 403/404 nunca debe fabricar recursos ni conservar acceso visual al recurso que el servidor acaba de rechazar.
5. El usuario puede ser dueño de una mascota, Familiar de las de otra cuenta y Cuidador de las de una tercera al mismo tiempo. No ocultar módulos completos ni la navegación de cuidado compartido por un rol global.
6. Premium siempre corresponde al propietario del recurso. Como solo el dueño escribe multimedia, se utiliza su plan autenticado cuando se confirma que es propietario; ser invitado Premium no habilita nada sobre recursos ajenos.

## 4. Arquitectura acordada

### 4.1 Archivos propuestos

Rutas relativas a frontend-web:

```text
features/
  cuidado-compartido/
    tipos.ts
    api.ts
    cuidado-compartido-context.tsx
  permissions/
    tipos.ts
    permisos-mascota.ts
    use-permisos-mascota.ts
tests/
  permisos/
    perfil.test.ts
    matriz.test.ts
    contexto.test.tsx
    hook.test.tsx
    integracion.test.tsx
```

Se conserva el nombre permissions acordado; funciones, comentarios y documentación nuevos se escriben en español. Los tests de pantallas existentes permanecen en su módulo.

### 4.2 Responsabilidades

- api.ts consulta y tipa el contrato mediante api-client; no reimplementa Bearer, refresh ni errores.
- El contexto mantiene una única consulta compartida por sesión y su estado; no es un motor de autorización. Se monta dentro del árbol privado para limpiar los vínculos al salir.
- obtenerPerfilSobreMascota(usuarioId, mascota, vinculos) es una función pura. Prioridad: identidad válida y propietario coincidente; en otro caso, vínculo activo que coincida con propietarioId e invitadoId; de lo contrario sinAcceso. No acepta un vínculo de otra persona ni una invitación pendiente como prueba de acceso.
- calcularPermisosMascota(perfil, esPremium) es una función pura que devuelve la matriz de acciones. Mantiene juntas las reglas simples; no se agrega una función por cada booleano salvo que una regla lo justifique.
- usePermisosMascota(mascota) lee los contextos, resuelve el perfil una vez y llama a la función de cálculo. No hace peticiones, mantiene estados derivados duplicados ni consulta el backend por componente.
- Los formularios con un selector de mascotas calculan opciones permitidas desde la colección y la misma función pura. No llaman hooks dentro de un map ni crean copias de la matriz.
- Cada acción combina permiso con condiciones propias: carga, envío pendiente, modalidad editable, datos válidos y, para confirmar, puedeConfirmar. No se mezclan todas esas condiciones dentro de la matriz de roles.

### 4.3 Carga, errores y actualización

- Exponer estados separados: cargando, listo y error. SinAcceso no representa una carga o un error de red.
- Para una mascota propia, el perfil se conoce sin esperar vínculos. Un fallo al consultar vínculos no bloquea editar mascotas propias ni habilita acciones sobre compartidas.
- Mientras falten vínculos válidos, no ofrecer escrituras compartidas. Mostrar estado de carga o error con reintento; no declarar que el servidor denegó acceso por un fallo de red.
- Consulta inicial única por sesión, con deduplicación de solicitudes en curso. Revalidar al volver el foco/visibilidad a la app y al cambiar de ruta autenticada. No consultar en cada render ni agregar polling continuo.
- En una revalidación, suspender escrituras que dependan del vínculo hasta confirmar el nuevo estado. Un error no mantiene acciones compartidas habilitadas por un dato anterior.
- Al cambiar usuario, cerrar sesión o desactivar cuenta, descartar vínculos y respuestas pendientes de la sesión anterior. Verificar el aislamiento del nuevo contexto sin reabrir el problema postergado de usePets.
- Si cambia el rol, desaparecen acciones y se cierran formularios incompatibles; no se envía la mutación. Una revocación retira los recursos afectados de la interfaz privada y provoca recarga de las colecciones correspondientes.
- Ante un 403 no hacer refresh de autenticación ni repetir automáticamente una mutación. Mostrar el rechazo, revalidar vínculos una vez y reconciliar recursos. Un 403 por Premium u otra regla no se etiqueta automáticamente como revocación: el resultado de la consulta decide.
- Si la app no recibe una notificación del servidor, no puede conocer un cambio remoto instantáneamente. Estos disparadores reducen la demora visual; la autorización efectiva sigue siendo del backend en cada petición.

## 5. Tareas técnicas por fase

Todas las tareas comienzan pendientes. Dependencias indicadas por ID. Una tarea se cierra solo con la evidencia de su columna de verificación.

### Fase A: contrato y reglas puras

| ID | Tarea y entregable | Dependencias | Verificación medible |
|---|---|---|---|
| P01 | Agregar tipos de la respuesta de /cuidado-compartido/me, AccesoDetalle y perfiles; documentar normalización Familia/Cuidador. No inventar campos en Pet. | Ninguna | Prueba de contrato compara nombres, tipos y nulabilidad con DTO Java y valores del enum. TypeScript rechaza un perfil no admitido. |
| P02 | Implementar obtenerPerfilSobreMascota en permisos-mascota.ts. | P01 | PR01: propietario sin vínculos; Familia y Cuidador activos; inactivo; invitado ajeno; propietario ajeno; sin usuario; sin vínculo. Una misma cuenta resuelve tres perfiles distintos sobre tres mascotas. |
| P03 | Implementar calcularPermisosMascota y tipos de salida con permisos explícitos de perfil, salud, lectura, multimedia y desconfirmación. | P02 | PR02: tabla completa de cuatro perfiles por Free/Premium; prueba exacta del objeto esperado por combinación. Ningún invitado gana escritura de multimedia por ser Premium. |
| P04 | Definir y probar la combinación de permisos con confirmación y cambios de imagen. Mantener reglas de dominio existentes. | P03 | PR03: puedeConfirmar true/false en cada perfil; Cuidador confirmado sin desconfirmación; dueño Free conserva foto, elige avatar y quita imagen, pero no asigna otra foto. |

### Fase B: consulta compartida y hook

| ID | Tarea y entregable | Dependencias | Verificación medible |
|---|---|---|---|
| P05 | Agregar consulta GET en cuidado-compartido/api.ts reutilizando api-client. | P01 | PR04: método y ruta exactos, sin body; respuesta mapeada correctamente; errores de red y backend conservados; 403 sin POST /auth/refresh ni reintento de mutación. |
| P06 | Implementar proveedor/contexto privado con estado, datos y recargar; montar dentro de ContenidoAutenticado. | P05 | PR05: varios consumidores simultáneos generan un solo GET en curso; carga, éxito, error y reintento visibles; desmontaje elimina vínculos. La prueba admite remount deliberado de StrictMode sin confundirlo con consultas por consumidor. |
| P07 | Implementar aislamiento por identidad y revalidación en foco/visibilidad y cambio de ruta, con limpieza de listeners y deduplicación. | P06 | PR06: sesión A pendiente y sesión B activa no mezclan resultados; ráfaga de disparadores comparte petición; un evento tras desmontar no consulta; no hay polling ni bucle tras error. |
| P08 | Implementar usePermisosMascota como adaptador del contexto y las dos funciones puras; estado diferenciado. | P03, P06 | PR07: hook no consulta por sí mismo; dueño conserva permisos si fallan vínculos; invitado en carga/error carece de escrituras; dato actualizado cambia perfil y permisos sin useState de booleanos derivados. |

### Fase C: integrar pantallas, formularios y acciones

| ID | Tarea y entregable | Dependencias | Verificación medible |
|---|---|---|---|
| P09 | Migrar el detalle y formulario de mascota al mecanismo común; conservar defensas antes de enviar, avatar Free y peso de solo lectura. | P04, P08 | PR08: ambas entradas de editar, eliminar y diálogos solo para dueño; Familiar/Cuidador no llaman update/delete; cambio de sesión o permiso con diálogo abierto impide enviar. Pasan pruebas previas de imagen y peso. |
| P10 | Aplicar permisos a historial y pantallas de eventos clínicos, detalles y formularios. Mantener consulta y cualquier exportación ya autorizada. | P08 | PR09: dueño y Familiar pueden gestionar; Cuidador consulta sin botones ni formulario de gestión. Rechazar envío si se pierde permiso con el formulario abierto. |
| P11 | Aplicar permisos a CRUD y cambio de estado de recordatorios en listado, detalle y formulario. | P08 | PR10: dueño/Familiar gestionan; Cuidador solo consulta. Selector de alta omite mascotas sin gestión de salud; ningún payload apunta a una mascota no permitida aunque cambie la selección o el permiso antes de enviar. |
| P12 | Corregir confirmar/desconfirmar en todas las entradas, incluidas tarjetas de inicio y detalles. | P04, P11 | PR11: no llamar confirm con puedeConfirmar=false; Cuidador puede confirmar cuando es true y nunca desconfirmar. Mantener ID de ocurrencia; estado confirmado permanece visible sin ofrecer acción prohibida. |
| P13 | Aplicar permisos a álbumes y fotos, incluidas acciones de encabezados, estados vacíos, detalles y diálogos. | P08 | PR12: dueño Premium crea/edita/agrega; dueño Free puede borrar contenido existente; invitados solo consultan. Si no se resuelve la mascota propietaria, no habilitar escritura por creadoPorId ni por el plan del invitado. |
| P14 | Revisar todos los selectores, accesos alternativos y estados vacíos de los módulos afectados. No ocultar navegación global por un vínculo. | P09–P13 | PR13: cuenta con mascotas propias, Familia y Cuidador ve todas las consultables y solo selecciona las aptas para la acción. Con cero opciones aptas no abre formulario vacío y recibe explicación coherente. |

### Fase D: cambios de permisos y recuperación

| ID | Tarea y entregable | Dependencias | Verificación medible |
|---|---|---|---|
| P15 | Reconciliar cambios de perfil/revocación con formularios abiertos y datos privados de colecciones/detalles. Centralizar la notificación de rechazo para no repetir consultas por componente. | P07, P09–P14 | PR14: Familia pasa a Cuidador y pierde gestión conservando lectura; acceso revocado retira datos afectados; mascotas propias y otros vínculos permanecen. No borrar globalmente todos los datos por cualquier 403. |
| P16 | Resolver errores 403/404/red/500 en operaciones afectadas sin anunciar éxito, renovar por 403 ni enviar otra mutación automáticamente. | P15 | PR15: rechazo deja mensaje y estado de carga finalizado; solo una revalidación de vínculos en curso; red/500 conserva datos del formulario cuando aún es válido; revocación confirmada cierra el formulario y retira el recurso. |

### Fase E: automatización, QA y cierre

| ID | Tarea y entregable | Dependencias | Verificación medible |
|---|---|---|---|
| P17 | Crear suites tests/permisos y extender las suites de pantallas de cada módulo según PR01–PR15. | P01–P16 | Las suites verifican botones/diálogos y llamadas reales al controlador o cliente simulado, incluyendo ausencia de mutaciones prohibidas. No limitarse a snapshots o a repetir la implementación. Cero skip nuevos en estos casos. |
| P18 | Incorporar las nuevas suites al descubrimiento y al informe CI, manteniendo contrato contra backend fijado. | P17 | Actualizar include de vitest.web.config.ts; reporte heredado las descubre; resumen-pruebas-web.mjs muestra módulo Permisos. Descargar Entity/PerfilCompartido.java en sparse-checkout para prueba de enum. Recuento de pruebas nuevas coincide con JSON/JUnit y no es cero. |
| P19 | Ejecutar validación local y QA real con tres cuentas exclusivas y perfiles mixtos; guardar evidencia sin secretos. | P18 | Cumplir matriz QA01–QA06 y registrar resultados automatizados, fallos heredados y pendientes reales. No presentar mocks como autorización del backend verificada. |
| P20 | Actualizar documentación e informe de implementación; revisar diff, alcance y evidencia antes de proponer commit. | P19 | Trazabilidad P01–P20/PR01–PR15/QA01–QA06 completa; archivos cambiados limitados al alcance; cada pendiente identificado. No publicar ni mezclar cambios anteriores automáticamente. |

## 6. Pruebas reales de aceptación

Preparación: backend y web en QA; cuentas descartables A (dueño), B (Familiar) y C (Cuidador). A comparte sus mascotas con B y C. B tiene además una mascota propia, para validar perfiles mixtos. Para una misma persona con ambos perfiles invitados, crear un segundo vínculo desde otro propietario: un par de cuentas no tiene dos accesos activos simultáneos.

| ID | Recorrido | Resultado y evidencia esperados |
|---|---|---|
| QA01 | Navegar con dueño, Familiar y Cuidador por mascotas, eventos, recordatorios, álbumes y fotos. | Registrar matriz de botones y lectura. Solo aparecen acciones permitidas; acciones propias conservan acceso. |
| QA02 | Con Cuidador, confirmar una ocurrencia válida del día; consultar otra futura/pasada y una ya confirmada. | Confirmación válida responde éxito; sin acción de desconfirmar ni confirmar fuera de habilitación; Network demuestra que no se envían las acciones omitidas. |
| QA03 | Con Familiar en formulario abierto, dueño cambia su perfil a Cuidador desde otra sesión; volver foco a la primera. | Revalidación cierra gestión; lectura continúa. Una petición que llegue antes de actualizar UI queda protegida por el backend y no provoca refresh/bucle. |
| QA04 | Revocar acceso desde otra sesión mientras se consulta detalle. Probar regreso de foco y navegación. | Desaparecen recursos de ese vínculo después de revalidar; propios/otros vínculos permanecen. Peticiones antiguas son rechazadas por backend sin recuperar acceso. |
| QA05 | Dueño Free/Premium y un invitado Premium sobre mascota ajena. | Solo dueño Premium agrega/edita multimedia; dueño Free puede eliminar, elegir avatar y quitar foto. Invitado Premium no modifica multimedia ajena. Preparar cambios de plan únicamente en QA con Esteban. |
| QA06 | Cerrar sesión, entrar con otra cuenta, recargar y provocar error de red durante consulta de vínculos. | No aparecen datos o permisos de la cuenta anterior; error/carga distinto de sinAcceso; reintento recupera permisos; ausencia de bucles y de solicitudes duplicadas por consumidor. |

No registrar contraseñas, códigos 2FA, tokens, cabeceras Authorization ni correos personales en evidencias. Guardar resultados, IDs de casos y capturas de interfaz sin secretos.

## 7. Verificación y CI

Desde frontend-web, una vez implementado el plan:

```powershell
npm run check:web
npx vitest run --config vitest.web.config.ts tests/permisos
npm run test:web:reporte
npm run test:auth
npm run build:windows
```

El comando enfocado requiere antes P18 porque el include actual no contempla tests/permisos. En CI se conserva el build Linux existente y el informe de todos los módulos; no agregar una instalación o compilación duplicada.

Alcance de las comprobaciones:

- TypeScript: contratos, enum, nulabilidad, API pública del hook y reglas sin booleanos opcionales ambiguos.
- Vitest: reglas puras, contexto, integración, recuperación y acciones de pantalla.
- QA: autorización efectiva y cambios entre sesiones con backend real.
- Revisar tsconfig.ci.json, eslint.ci.config.mjs y el parser de contratos al agregar tipos anidados: extender compatibilidad de manera explícita, sin silenciar validaciones desconocidas.
- Fijar y registrar commit backend de referencia. No cambiar BACKEND_REF solo para sortear una discrepancia; el contrato utilizado debe existir en ese commit.
- Capturar una línea base antes de implementar: hay otros errores anteriores en revisión. Registrar sus nombres/resultados y comparar el informe completo. Este plan no los convierte en aprobados ni autoriza saltearlos. Los tests nuevos deben pasar y no introducir regresiones; una pipeline con fallos heredados debe seguir informándose como fallida.

## 8. Orden de ejecución y criterio de cierre

Ejecutar primero A y B para revisar la base antes de tocar módulos. Después integrar y revisar por separado P09 mascotas, P10 eventos, P11–P12 recordatorios y P13 álbumes/fotos, conservando la dinámica acordada de revisar cambios uno por uno. Finalizar con reconciliación transversal, automatización y QA.

El desarrollo se considera terminado cuando las veinte tareas tienen evidencia registrada, PR01–PR15 pasan sin omisiones nuevas, QA01–QA06 tienen resultados verificados, los permisos coinciden con la matriz y no hay regresiones atribuibles al cambio. Si falta preparación QA, registrar el caso pendiente y no afirmar cierre de QA. Diferenciar finalización de este plan documental de implementación futura.

Este documento no ejecuta las tareas de desarrollo, no modifica servicios del backend y no autoriza publicar cambios en Git.

## 9. Ejecución registrada: 2026-12-07

Desarrollo y automatización realizados. P01–P18 implementadas, P19 con validación automática completa y QA01–QA06 manuales postergados por decisión explícita del usuario. P20 documentada y revisada localmente; el cierre integral sigue condicionado a esos recorridos QA. No se publica una pipeline verde: quedan seis fallos anteriores en revisión.

Resultados: 86 pruebas nuevas de permisos aprobadas; suite web de 550 casos con 535 aprobadas, seis fallidas anteriores y nueve omitidas anteriores. Autenticación Node: 27 aprobadas. Tipos, lint y build de producción aprobados. La configuración de CI incluye los casos nuevos, sin ejecución remota ni publicación en esta entrega.

Trazabilidad por tarea, decisiones y evidencia: [informe de implementación](testing/permisos_mascotas_web_2026-12-07.md).
