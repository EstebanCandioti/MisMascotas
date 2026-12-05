# Resultados del frontend web

Backend de referencia: `054e191ceaebcf5a7b661e65fd14457be64f6a24`.

## Comprobaciones de código

| Comprobación | Resultado |
|---|---|
| TypeScript (incluye null y ausencia) | failure (5 errores en autenticación) |
| ESLint (elementos sin usar) | success |
| Autenticación existente (node:test) | success (27 pruebas) |
| Build de producción | success (Windows y Linux, instalación limpia) |

## Pruebas por módulo

| Módulo | Aprobadas | Fallidas | Omitidas |
|---|---:|---:|---:|
| Autenticación | 49 | 0 | 0 |
| Mascotas | 103 | 10 | 8 |
| Eventos clínicos | 54 | 0 | 0 |
| Recordatorios | 61 | 1 | 0 |
| Álbumes | 32 | 0 | 0 |
| Fotos | 29 | 0 | 0 |

**Total Vitest:** 328 aprobadas, 11 fallidas, 8 omitidas.

Las ocho pruebas de respuestas incompatibles están pospuestas por decisión de alcance; no cuentan como aprobadas.

## Detalle de fallos

<details><summary>Mascotas — Estado del módulo: datos, errores y concurrencia un alta pendiente no repuebla la lista después de deshabilitar el módulo</summary>

<pre>AssertionError: expected [ { …(13) } ] to deeply equal []
    at D:/AAAIES/MisMascotas-front/frontend-web/tests/mascotas/estado.test.tsx:171:33
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:2864:20</pre>

</details>

<details><summary>Mascotas — Alta y edición: entradas y resultados declarados RN004: un usuario Free ve bloqueada la modificación de foto</summary>

<pre>AssertionError: La validación del backend no sustituye el bloqueo visual requerido: expected false to be true // Object.is equality
    at D:/AAAIES/MisMascotas-front/frontend-web/tests/mascotas/formulario.test.tsx:152:116
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:1695:35
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:2864:26
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3402:20
    at new Promise (&lt;anonymous&gt;)
    at runWithCancel (file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3397:10)
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3381:20
    at new Promise (&lt;anonymous&gt;)
    at runWithTimeout (file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3339:10)
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3989:64</pre>

</details>

<details><summary>Mascotas — Alta y edición: entradas y resultados declarados CU13: editar perfil no permite modificar directamente el peso clínico</summary>

<pre>AssertionError: expected false to be true // Object.is equality
    at D:/AAAIES/MisMascotas-front/frontend-web/tests/mascotas/formulario.test.tsx:158:64
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:1695:35
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:2864:26
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3402:20
    at new Promise (&lt;anonymous&gt;)
    at runWithCancel (file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3397:10)
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3381:20
    at new Promise (&lt;anonymous&gt;)
    at runWithTimeout (file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3339:10)
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3989:64</pre>

</details>

<details><summary>Mascotas — Alta y edición: entradas y resultados declarados contrato de foto: editar otro campo omite la foto que no se modificó</summary>

<pre>AssertionError: expected { nombre: 'Luna nueva', …(9) } to not have property &quot;fotoPerfil&quot;
    at D:/AAAIES/MisMascotas-front/frontend-web/tests/mascotas/formulario.test.tsx:167:42
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:2864:20</pre>

</details>

<details><summary>Mascotas — Listado y detalle según datos y estado CU13/CU14: una mascota compartida no ofrece editar ni eliminar como propietario</summary>

<pre>AssertionError: expected [ &lt;button …(2)&gt;…(1)&lt;/button&gt;, …(1) ] to have a length of +0 but got 2
    at Proxy.&lt;anonymous&gt; (file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/index.D5jWOaqm.js:1864:20)
    at Proxy.&lt;anonymous&gt; (file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/index.D5jWOaqm.js:1659:14)
    at Proxy.methodWrapper (file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/chai/index.js:1737:25)
    at D:/AAAIES/MisMascotas-front/frontend-web/tests/mascotas/pantallas.test.tsx:73:73
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:2864:20</pre>

</details>

<details><summary>Mascotas — Listado y detalle según datos y estado una respuesta tardía del detalle anterior no sustituye la mascota de la ruta actual</summary>

<pre>TestingLibraryElementError: Unable to find an accessible element with the role &quot;heading&quot; and name &quot;Nala&quot;

Here are the accessible roles:

  banner:

  Name &quot;&quot;:
  &lt;header
    class=&quot;screen-header&quot;
  /&gt;

  --------------------------------------------------
  button:

  Name &quot;Volver&quot;:
  &lt;button
    aria-label=&quot;Volver&quot;
    class=&quot;icon-btn&quot;
  /&gt;

  Name &quot;Editar mascota&quot;:
  &lt;button
    aria-label=&quot;Editar mascota&quot;
    class=&quot;icon-btn&quot;
  /&gt;

  Name &quot;Editar mascota&quot;:
  &lt;button
    class=&quot;secondary-action&quot;
  /&gt;

  Name &quot;Eliminar mascota&quot;:
  &lt;button
    class=&quot;danger-action&quot;
  /&gt;

  --------------------------------------------------
  heading:

  Name &quot;Luna&quot;:
  &lt;h1 /&gt;

  Name &quot;Luna&quot;:
  &lt;h2 /&gt;

  --------------------------------------------------
  paragraph:

  Name &quot;&quot;:
  &lt;p /&gt;

  Name &quot;&quot;:
  &lt;p /&gt;

  --------------------------------------------------
  strong:

  Name &quot;&quot;:
  &lt;strong /&gt;

  Name &quot;&quot;:
  &lt;strong /&gt;

  Name &quot;&quot;:
  &lt;strong /&gt;

  Name &quot;&quot;:
  &lt;strong /&gt;

  --------------------------------------------------
  region:

  Name &quot;Historial clínico&quot;:
  &lt;section
    aria-label=&quot;Historial clínico&quot;
  /&gt;

  --------------------------------------------------
  link:

  Name &quot;Ver álbumes de Luna&quot;:
  &lt;a
    href=&quot;/albumes?mascotaId=11111111-1111-4111-8111-111111111111&quot;
  /&gt;

  --------------------------------------------------

Ignored nodes: comments, script, style
&lt;body&gt;
  &lt;div&gt;
    &lt;header
      class=&quot;screen-header&quot;
    &gt;
      &lt;button
        aria-label=&quot;Volver&quot;
        class=&quot;icon-btn&quot;
      &gt;
        &lt;svg
          aria-hidden=&quot;true&quot;
          class=&quot;lucide lucide-chevron-left&quot;
          fill=&quot;none&quot;
          height=&quot;24&quot;
          stroke=&quot;currentColor&quot;
          stroke-linecap=&quot;round&quot;
          stroke-linejoin=&quot;round&quot;
          stroke-width=&quot;2&quot;
          viewBox=&quot;0 0 24 24&quot;
          width=&quot;24&quot;
          xmlns=&quot;http://www.w3.org/2000/svg&quot;
        &gt;
          &lt;path
            d=&quot;m15 18-6-6 6-6&quot;
          /&gt;
        &lt;/svg&gt;
      &lt;/button&gt;
      &lt;div&gt;
        &lt;h1&gt;
          Luna
        &lt;/h1&gt;
        &lt;p&gt;
          Detalle de mascota
        &lt;/p&gt;
      &lt;/div&gt;
      &lt;div
        class=&quot;header-action&quot;
      &gt;
        &lt;button
          aria-label=&quot;Editar mascota&quot;
          class=&quot;icon-btn&quot;
        &gt;
          &lt;svg
            aria-hidden=&quot;true&quot;
            class=&quot;lucide lucide-pencil&quot;
            fill=&quot;none&quot;
            height=&quot;24&quot;
            stroke=&quot;currentColor&quot;
            stroke-linecap=&quot;round&quot;
            stroke-linejoin=&quot;round&quot;
            stroke-width=&quot;2&quot;
            viewBox=&quot;0 0 24 24&quot;
            width=&quot;24&quot;
            xmlns=&quot;http://www.w3.org/2000/svg&quot;
          &gt;
            &lt;path
              d=&quot;M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z&quot;
            /&gt;
            &lt;path
              d=&quot;m15 5 4 4&quot;
            /&gt;
          &lt;/svg&gt;
        &lt;/button&gt;
      &lt;/div&gt;
    &lt;/header&gt;
    &lt;div
      class=&quot;profile-hero&quot;
    &gt;
      &lt;div
        aria-label=&quot;Luna, Gato&quot;
        class=&quot;pet-avatar lg&quot;
        style=&quot;background: rgb(217, 205, 252);&quot;
      &gt;
        &lt;span
          aria-hidden=&quot;true&quot;
        &gt;
          🐱
        &lt;/span&gt;
      &lt;/div&gt;
      &lt;h2&gt;
        Luna
      &lt;/h2&gt;
      &lt;p&gt;
        Gato
      &lt;/p&gt;
    &lt;/div&gt;
    &lt;div
      class=&quot;pet-detail-grid&quot;
    &gt;
      &lt;section
        class=&quot;card metric-card&quot;
      &gt;
        &lt;div&gt;
          &lt;span&gt;
            Peso actual
          &lt;/span&gt;
          &lt;strong&gt;
            No informado
          &lt;/strong&gt;
        &lt;/div&gt;
        &lt;svg
          aria-hidden=&quot;true&quot;
          class=&quot;lucide lucide-weight&quot;
          fill=&quot;none&quot;
          height=&quot;24&quot;
          stroke=&quot;currentColor&quot;
          stroke-linecap=&quot;round&quot;
          stroke-linejoin=&quot;round&quot;
          stroke-width=&quot;2&quot;
          viewBox=&quot;0 0 24 24&quot;
          width=&quot;24&quot;
          xmlns=&quot;http://www.w3.org/2000/svg&quot;
        &gt;
          &lt;circle
            cx=&quot;12&quot;
            cy=&quot;5&quot;
            r=&quot;3&quot;
          /&gt;
          &lt;path
            d=&quot;M6.5 8a2 2 0 0 0-1.905 1.46L2.1 18.5A2 2 0 0 0 4 21h16a2 2 0 0 0 1.925-2.54L19.4 9.5A2 2 0 0 0 17.48 8Z&quot;
          /&gt;
        &lt;/svg&gt;
      &lt;/section&gt;
      &lt;section
        class=&quot;card &quot;
      &gt;
        &lt;div
          class=&quot;pet-detail-field&quot;
        &gt;
          &lt;span&gt;
            Especie
          &lt;/span&gt;
          &lt;strong&gt;
            Gato
          &lt;/strong&gt;
        &lt;/div&gt;
        &lt;div
          class=&quot;pet-detail-field&quot;
        &gt;
          &lt;span&gt;
            Raza
          &lt;/span&gt;
          &lt;strong&gt;
            No informada
          &lt;/strong&gt;
        &lt;/div&gt;
        &lt;div
          class=&quot;pet-detail-field&quot;
        &gt;
          &lt;span&gt;
            Edad
          &lt;/span&gt;
          &lt;strong&gt;
            No informada
          &lt;/strong&gt;
        &lt;/div&gt;
      &lt;/section&gt;
    &lt;/div&gt;
    &lt;section
      aria-label=&quot;Historial clínico&quot;
    &gt;
      11111111-1111-4111-8111-111111111111
    &lt;/section&gt;
    &lt;div
      class=&quot;integration-links pet-album-access&quot;
    &gt;
      &lt;a
        href=&quot;/albumes?mascotaId=11111111-1111-4111-8111-111111111111&quot;
      &gt;
        &lt;svg
          aria-hidden=&quot;true&quot;
          class=&quot;lucide lucide-album&quot;
          fill=&quot;none&quot;
          height=&quot;24&quot;
          stroke=&quot;currentColor&quot;
          stroke-linecap=&quot;round&quot;
          stroke-linejoin=&quot;round&quot;
          stroke-width=&quot;2&quot;
          viewBox=&quot;0 0 24 24&quot;
          width=&quot;24&quot;
          xmlns=&quot;http://www.w3.org/2000/svg&quot;
        &gt;
          &lt;rect
            height=&quot;18&quot;
            rx=&quot;2&quot;
            ry=&quot;2&quot;
            width=&quot;18&quot;
            x=&quot;3&quot;
            y=&quot;3&quot;
          /&gt;
          &lt;polyline
            points=&quot;11 3 11 11 14 8 17 11 17 3&quot;
          /&gt;
        &lt;/svg&gt;
         Ver álbumes de
        Luna
      &lt;/a&gt;
    &lt;/div&gt;
    &lt;div
      class=&quot;pet-detail-actions&quot;
    &gt;
      &lt;button
        class=&quot;secondary-action&quot;
      &gt;
        &lt;svg
          aria-hidden=&quot;true&quot;
          class=&quot;lucide lucide-pencil&quot;
          fill=&quot;none&quot;
          height=&quot;24&quot;
          stroke=&quot;currentColor&quot;
          stroke-linecap=&quot;round&quot;
          s</pre>

</details>

<details><summary>Mascotas — Eliminación: confirmación y recuperación CU14 paso 4: advierte que los cuidadores perderán acceso</summary>

<pre>AssertionError: expected 'CONFIRMAR ACCIÓNEliminar a LunaEsta a…' to match /cuidador|acceso compartido/i
    at D:/AAAIES/MisMascotas-front/frontend-web/tests/mascotas/pantallas.test.tsx:129:33
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:2864:20</pre>

</details>

<details><summary>Mascotas — Eliminación: confirmación y recuperación CU14 paso 5: ofrece exportar el historial antes de eliminar</summary>

<pre>AssertionError: expected null not to be null
    at D:/AAAIES/MisMascotas-front/frontend-web/tests/mascotas/pantallas.test.tsx:136:24
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:2864:20</pre>

</details>

<details><summary>Mascotas — Presentación de datos de mascota no inventa edad para fecha inválida o futura: 2026-02-30</summary>

<pre>AssertionError: expected 'Menos de 1 año' to be null
    at D:/AAAIES/MisMascotas-front/frontend-web/tests/mascotas/presentacion.test.tsx:23:62
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:2949:64
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:1695:35
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:2864:26
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3402:20
    at new Promise (&lt;anonymous&gt;)
    at runWithCancel (file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3397:10)
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3381:20
    at new Promise (&lt;anonymous&gt;)
    at runWithTimeout (file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3339:10)</pre>

</details>

<details><summary>Mascotas — Presentación de datos de mascota no inventa edad para fecha inválida o futura: 2026-12-06</summary>

<pre>AssertionError: expected '-1 años' to be null
    at D:/AAAIES/MisMascotas-front/frontend-web/tests/mascotas/presentacion.test.tsx:23:62
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:2949:64
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:1695:35
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:2864:26
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3402:20
    at new Promise (&lt;anonymous&gt;)
    at runWithCancel (file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3397:10)
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3381:20
    at new Promise (&lt;anonymous&gt;)
    at runWithTimeout (file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3339:10)</pre>

</details>

<details><summary>Recordatorios — una ocurrencia se ordena por fechaProgramada y no por el inicio histórico de su serie</summary>

<pre>AssertionError: expected [ …(2) ] to deeply equal [ { …(20) }, …(1) ]
    at D:/AAAIES/MisMascotas-front/frontend-web/tests/recordatorios/presentacion.test.ts:23:46
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:1695:35
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:2864:26
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3402:20
    at new Promise (&lt;anonymous&gt;)
    at runWithCancel (file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3397:10)
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3381:20
    at new Promise (&lt;anonymous&gt;)
    at runWithTimeout (file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3339:10)
    at file:///D:/AAAIES/MisMascotas-front/frontend-web/node_modules/vitest/dist/chunks/run.zBhXlcZQ.js:3989:64</pre>

</details>


## Consultar el informe

En esta ejecución, abrir **Artifacts → pruebas-frontend-web-…**. Descargar y abrir `index.html`; filtrar por módulo o por pruebas fallidas. Los archivos `resultados.json`, `junit.xml`, `auth-junit.xml` y los logs permiten ampliar el detalle.
