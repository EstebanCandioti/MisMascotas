# Distribución local de MisMascotas para testers

## Entrega actual preparada

Versión: **qa-2026.11.23-01**. Esquema inicial: **V9**. Seed para volúmenes nuevos:
**qa-base-v2**.

Archivo para entregar:

`distribucion/qa-web/MisMascotas-QA-qa-2026.11.23-01.zip`

Incluye Compose, la configuración ficticia ya utilizada, guía, cuentas, versiones
y sumas SHA-256. QA mantiene los dos comandos del README, sin instalar Java, Node,
Git, PostgreSQL o Postman para las pruebas Web.

## Imágenes y procedencia

Backend y DB se publicaron por la pipeline del commit
`21c28c70628a4fbbd618e3915bcddde5db94391d` de `backend`:

- `estebancandioti/mismascotas-backend:sha-21c28c70628a4fbbd618e3915bcddde5db94391d`.
- `estebancandioti/mismascotas-db-qa:sha-21c28c70628a4fbbd618e3915bcddde5db94391d`.

[Ejecución de la pipeline](https://github.com/EstebanCandioti/MisMascotas/actions/runs/45293941138):
481 pruebas aprobadas y verificación del seed, arranque y persistencia de las imágenes.

La Web conserva `estebancandioti/mismascotas-web:qa-2026.10.25-01`; no se reconstruye
ni se atribuye un commit de origen que no está verificado. Mailpit conserva v1.31.5.
Las imágenes de aplicación son públicas y sus digests están fijados en Compose.

Las fuentes de la imagen DB y el backend de esta entrega están en el commit anterior
de la rama `backend`, no en las recetas históricas del checkout de testing:

- [Dockerfile DB](https://github.com/EstebanCandioti/MisMascotas/blob/21c28c70628a4fbbd618e3915bcddde5db94391d/docker/qa-db/Dockerfile).
- [Base consolidada B9](https://github.com/EstebanCandioti/MisMascotas/blob/21c28c70628a4fbbd618e3915bcddde5db94391d/backend/src/main/resources/db/migration/B9__esquema_actual.sql).
- [Contrato Flyway](https://github.com/EstebanCandioti/MisMascotas/blob/21c28c70628a4fbbd618e3915bcddde5db94391d/docs/flyway_qa.md).

## Arranque, datos y actualización

- El paquete utiliza `image`, sin `build` ni montajes SQL del repositorio.
- Se conserva el proyecto Compose `mismascotas-qa` y el volumen lógico `datos_qa`.
- Un volumen vacío recibe directamente el esquema actual, 15 estados y seis usuarios,
  15 mascotas, 20 eventos clínicos y 15 recordatorios ficticios.
- El backend tiene habilitados Flyway y la adopción verificada de QA. Registra V9
  para la base actual; sobre la estructura histórica reconocida registra V1 y aplica
  las actualizaciones. Una estructura desconocida detiene el arranque para revisión.
- La actualización no borra el volumen ni recarga el seed. Se comprueba disponibilidad
  TCP e inicialización antes de arrancar el backend, y luego su estado saludable.
- Los scripts de restauración de la pila de desarrollo `mismascotas-web-testing`
  no deben ejecutarse sin adaptar su alcance al paquete de distribución.
- Una vez migrada la base, no volver a imágenes anteriores sobre ese volumen sin
  revisar compatibilidad y respaldos.

Web, API y Mailpit siguen publicándose solo en localhost: 3000, 8080 y 8025.
La URL de API está incorporada en la Web como `http://localhost:8080`; cambiarla
requiere otra imagen Web. Se mantiene el soporte verificado `linux/amd64`.

La configuración distribuida contiene solo valores ficticios y una clave pública
de QA. SMTP apunta exclusivamente a Mailpit. No se distribuyen credenciales de
Supabase, Mercado Pago, correo real ni Docker Hub.

## Alcance funcional

La Web histórica conserva sus pantallas y defectos conocidos; esta entrega no
agrega interfaz Premium. El backend incluye el nuevo ciclo de suscripciones y
webhook. Las pruebas reales de MP requieren coordinación y configuración específica,
incluida la recepción pública del webhook; el paquete por sí solo no publica esa URL.

## Validación de la distribución

La comprobación usa un proyecto Docker temporal con volumen propio, sin modificar
la base existente de QA ni Supabase. Prueba el Compose entregado en los puertos
reales cuando están libres:

1. Instalación nueva: cuatro servicios saludables, cantidades del seed y baseline V9.
2. Web accesible por HTTP, API protegida sin token y seis cuentas con login/2FA
   mediante API y Mailpit, comprobando perfil, Premium y mascotas.
3. Arranque de la entrega histórica en otro volumen temporal, agregado de una cuenta
   y modificación de una nota.
4. Actualización de ese mismo volumen con las imágenes nuevas; comparación de todos
   los valores de usuarios, mascotas, eventos y recordatorios antes/después.
5. Recreación de contenedores conservando el volumen; los datos y el historial permanecen.

`version.json` conserva los resultados concretos de la ejecución y los digests.
No se presenta esta comprobación como una nueva suite Selenium completa: las pruebas
de login/2FA se realizan por API. Los contenedores y volúmenes temporales se retiran
al terminar; el volumen habitual de los testers no se usa en la validación.

## Mantenimiento del ZIP

Actualizar imágenes/versiones, ejecutar la validación, regenerar `version.json`,
`SHA256SUMS.txt` y el ZIP. Comprobar que sus seis entradas coincidan con los archivos
distribuidos. Una nueva imagen en Docker Hub no modifica un paquete fijado por digest;
la siguiente entrega debe actualizar sus referencias y su versión.

## Entrega anterior

El ZIP `MisMascotas-QA-qa-2026.10.25-01.zip` se conserva como registro histórico.
Usaba seed qa-base-v1 y builds de backend/Web cuyo commit no estaba verificado.
Para una instalación o actualización actual se entrega el ZIP del 23 de noviembre.
