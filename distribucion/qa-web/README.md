# MisMascotas — paquete de pruebas Web

Versión: **qa-2026.11.23-01**. Base inicial: **V9 / qa-base-v2**.

## Preparación

1. Instalar y abrir Docker Desktop, con contenedores Linux. Mantenerlo abierto.
2. Extraer el ZIP completo en una carpeta. Conservar juntos `compose.yaml` y
   `configuracion-qa.env`; no hace falta editarlos.
3. Abrir una terminal en esa carpeta. En Windows, escribir `powershell` en la
   barra de direcciones del Explorador y pulsar Enter.

Esta entrega contiene imágenes Linux para Intel/AMD de 64 bits. Para las pruebas
Web no requiere Java, Node, Git, Postman ni PostgreSQL instalados. Mac/ARM no fue
verificado para esta entrega.

## Descargar y encender

Ejecutar, en este orden:

```powershell
docker compose pull
docker compose up -d --wait
```

La primera descarga puede tardar varios minutos. Docker debe terminar sin errores
y los cuatro servicios deben figurar saludables antes de probar.

- Aplicación: http://localhost:3000
- Correos de verificación: http://localhost:8025
- API: http://localhost:8080

Los puertos 3000, 8080 y 8025 deben estar libres. No ejecutar a la vez otro entorno
que use esos puertos. La dirección de la API está incorporada en la imagen Web;
cambiar el puerto de la API requiere una Web preparada para ese cambio.

## Actualizar una instalación anterior

Reemplazar los archivos del paquete por los de este ZIP y ejecutar los mismos dos
comandos de descarga y encendido. El proyecto sigue llamándose `mismascotas-qa`
y conserva el volumen `datos_qa`; no hace falta restaurar datos ni ejecutar SQL.

La primera actualización puede tardar más: el backend verifica la estructura y
actualiza las tablas mediante Flyway antes de quedar listo. Los datos existentes
se conservan y el seed no vuelve a ejecutarse.

**No ejecutar `docker compose down -v` ni borrar el volumen para actualizar:**
esas acciones eliminarían los datos guardados. Si aparece un error de estructura
desconocida o migración, conservar el diagnóstico y avisar al responsable de QA.

Una vez actualizado, no volver a la entrega anterior sobre ese mismo volumen
sin coordinarlo con el responsable: la estructura de la base ya fue actualizada.

## Iniciar sesión

Consultar las cuentas ficticias en `cuentas-qa.md`.

1. Abrir la aplicación e ingresar el email y la contraseña de una cuenta QA.
2. Abrir Mailpit, buscar ese destinatario y abrir el mensaje más reciente.
3. Copiar el código de seis dígitos y completar la verificación en la aplicación.

El correo queda en Mailpit; no llega a Gmail ni a una dirección real. También
se pueden crear cuentas de prueba con direcciones `@mismascotas.test`.

## Datos y alcance

Un volumen nuevo recibe seis usuarios, 15 mascotas, 20 eventos clínicos y 15
recordatorios. Las cuentas y contraseñas son las de la entrega anterior. Las fechas
son relativas al día de carga en Argentina. Cada PC tiene su propia base.

Un volumen anterior conserva lo que el tester ya tenía: actualizar no restaura
las cantidades iniciales. Los datos permanecen al apagar, recrear contenedores o
descargar otra vez las mismas imágenes.

El backend y la DB corresponden al commit `21c28c7`, verificado por la pipeline.
La Web conserva la imagen de la entrega anterior. Esta actualización no agrega
pantallas de Premium a esa Web. Las pruebas reales de Mercado Pago requieren
coordinación y configuración específica con el responsable; no se distribuyen
claves de MP ni se publica el webhook en Internet desde este paquete.

La configuración contiene únicamente credenciales ficticias y una clave pública
de QA. Los servicios se publican solo en localhost. No usar cuentas ni información
personales o de producción.

Las imágenes están fijadas por digest para que todos prueben esta misma entrega.
`version.json` identifica cada una y su origen; la revisión Git de la Web histórica
sigue sin verificarse. Publicar otra imagen no cambia por sí solo esta entrega.

Al informar un problema, indicar **qa-2026.11.23-01**, el caso probado, los pasos,
el resultado observado y una captura sin códigos ni contraseñas.

## Apagar y volver a usar

```powershell
docker compose stop
docker compose up -d --wait
```

Para retirar los contenedores conservando los datos:

```powershell
docker compose down
```

La restauración del seed es una operación diferente. Solicitar el procedimiento
si una tanda necesita volver al estado inicial.

## Si no abre

```powershell
docker compose ps
docker compose logs --tail 100
```

Conservar el mensaje relevante y compartirlo con el responsable. Evitar enviar
correos de Mailpit, códigos de verificación o archivos con sesiones.
