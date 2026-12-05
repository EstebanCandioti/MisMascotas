# Piloto de revisión estática: Mascotas

> Este documento conserva el primer piloto. La ampliación a contratos y comportamiento se describe en [el plan](plan_pruebas_mascotas_web.md) y [los resultados del 05/12/2026](resultados_mascotas_web_2026-12-05.md).

## Objetivo y alcance

Comprobar tipos, propiedades, argumentos y usos de datos nulos o ausentes en el
módulo Mascotas del frontend web. Detectar variables, imports, parámetros y errores
capturados que no se utilizan. Esta fase no valida comportamiento ni reemplaza los
casos de uso o la comparación del contrato JSON con el backend.

Se incluyen `features/pets/`, las pantallas `pets-view.tsx` y `pet-detail-view.tsx`
y las páginas de `app/(authenticated)/mascotas/`.

## Decisiones

- Extender el tsconfig del proyecto para conservar resolución de imports y tipos
  del framework. Mantener modo estricto y activar `exactOptionalPropertyTypes`:
  una propiedad opcional puede omitirse; no significa que admita `null` ni que
  deba enviarse explícitamente como `undefined`.
- TypeScript también revisa los archivos importados. El alcance inicial es el
  módulo, pero un error en una dependencia compartida puede bloquearlo. No se
  filtran diagnósticos ni se sustituyen dependencias reales por declaraciones falsas.
- No emitir JavaScript ni caché incremental desde este comando.
- Reutilizar los parsers y plugins de ESLint existentes, desactivar sus reglas
  para este comando aislado y habilitar únicamente detección de elementos sin usar.
  No cambiar el lint global ni incorporar reglas de formato o hooks en este piloto.
- No agregar dependencias ni modificar la pipeline de GitHub en esta primera fase.
- Conservar los cambios locales previos y no modificar servicios ni datos externos.

## Contratos y nulabilidad

La revisión usa `Pet` y `PetRequest` existentes. TypeScript comprueba su utilización;
no demuestra que una respuesta HTTP real cumpla el contrato. `apiRequest<Pet>` por
sí solo tampoco valida el JSON recibido.

Para una futura comparación con Java se conservan las decisiones acordadas:
UUID y fechas se comparan como `string`; números Java como `number`. Se distingue
campo omitido, opcional y nulo según la serialización y el contrato del endpoint.
Se excluye `fotoPerfilInformada` por `@JsonIgnore`, y los campos locales como
`mascotaNombre` y `reenvioDisponibleEn`. No se infiere obligatoriedad o nulabilidad
solo a partir de que un atributo Java sea un objeto.

## Ejecución

Desde `frontend-web`, con las dependencias instaladas:

```bash
npm run typecheck:mascotas
npm run lint:mascotas
npm run check:mascotas
```

No necesitan iniciar navegador, backend ni PostgreSQL.

## Criterios de éxito

1. Ambos comandos revisan los archivos declarados y terminan sin errores ni avisos.
2. Un uso incompatible de tipos o un acceso inseguro a un nullable provoca error.
3. Un import o una variable sin usar provoca error de ESLint.
4. Los diagnósticos heredados de archivos compartidos se informan explícitamente.
5. No se cambian contratos ni reglas funcionales para conseguir que pase el chequeo.

## Siguiente fase

Revisar los CU de alta, edición, consulta y eliminación de mascota y declarar
entradas y resultados esperados antes de implementar pruebas de comportamiento.
La revisión estática no verifica mensajes, permisos, límites ni interacciones reales.

## Ajustes encontrados en dependencias compartidas

El primer chequeo detectó ocho diagnósticos de opcionales en `lib/api/api-client.ts`
y `lib/api/api-error.ts`, además de la falta de tipos Node para `process.env`.
Se agregan los tipos Node ya instalados al tsconfig del piloto. El cliente HTTP
omite `body`, `retryAfterSeconds` e `intentosRestantes` cuando no tienen valor,
en vez de construir propiedades opcionales con `undefined` explícito. Se conserva
el valor cero y el comportamiento de fetch y de los errores.

Los campos de la instancia local `ApiError` se declaran como `tipo | undefined`,
porque su constructor siempre los asignaba. Sus opciones siguen siendo opcionales.
Esto describe la forma real de ese objeto local; no modifica los DTO ni el JSON
del backend. Se conservan las modificaciones previas en esos archivos.

## Resultado del piloto

- Diez archivos raíz del módulo, más sus dependencias importadas, revisados por
  TypeScript con `strict` y `exactOptionalPropertyTypes`.
- `npm run check:mascotas`: aprobado, sin errores ni advertencias.
- Las 27 pruebas existentes de autenticación aprobaron antes y después de los
  ajustes al cliente HTTP compartido.
- Comprobación negativa en memoria: se detectaron asignación de tipo incompatible,
  propiedad inexistente, acceso inseguro a null, null en un campo no nullable,
  y asignación de undefined a una propiedad opcional que no lo admite.
- ESLint detectó un import y una variable intencionalmente sin usar en memoria.
  No se dejaron errores de prueba en el código del módulo.
- No se editaron los archivos funcionales de Mascotas ni sus tipos `Pet`/`PetRequest`.
- Las nuevas comprobaciones todavía no están conectadas a GitHub Actions.

No se ejecutaron recorridos de navegador, build de producción ni pruebas de
comportamiento de Mascotas. Tampoco se implementó comparación automática Java/JSON:
son fases distintas que requieren su declaración y validación específicas.
