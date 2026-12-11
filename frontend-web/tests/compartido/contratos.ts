import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

export type Campo = { nombre: string; tipos: string[]; nullable: boolean; opcional: boolean; admiteUndefined?: boolean; variantes?: Campo[][]; elemento?: Campo };
export type Politica = {
  nulos?: string[]; locales?: string[]; solicitud?: boolean; directorio?: "DTO" | "Exception";
  sinNull?: string[]; obligatorios?: string[];
  inclusionNull?: "NON_NULL"; creadorDelegado?: boolean;
  objetos?: Record<string, Politica & { dto: string }>;
};
const backend = path.resolve(process.env.FRONTEND_BACKEND_DIR ?? process.env.MASCOTAS_BACKEND_DIR ?? "../backend");
const programa = ts.createProgram([
  "auth", "pets", "clinical-events", "reminders", "albums", "photos",
].map((modulo) => path.resolve(`features/${modulo}/types.ts`)).concat(path.resolve("lib/api/api-error.ts")), {
  strict: true, exactOptionalPropertyTypes: true, skipLibCheck: true,
  target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  baseUrl: process.cwd(), paths: { "@/*": ["./*"] },
});
const comprobador = programa.getTypeChecker();

function cierre(texto: string, inicio: number): number {
  let nivel = 0;
  let comillas = false;
  for (let i = inicio; i < texto.length; i++) {
    if (texto[i] === '"' && texto[i - 1] !== "\\") comillas = !comillas;
    if (comillas) continue;
    if (texto[i] === "(") nivel++;
    if (texto[i] === ")" && --nivel === 0) return i;
  }
  throw new Error("Anotación o record Java sin cierre");
}

function sinAnotaciones(texto: string): string {
  let resultado = "";
  for (let i = 0; i < texto.length; i++) {
    if (texto[i] !== "@") { resultado += texto[i]; continue; }
    i++;
    while (i < texto.length && /[\w.]/.test(texto[i]!)) i++;
    while (/\s/.test(texto[i] ?? "")) i++;
    if (texto[i] === "(") i = cierre(texto, i) + 1;
    i--;
  }
  return resultado.trim();
}

function leerJava(dto: string, politica: Politica): Campo[] {
  const fuente = readFileSync(path.join(backend, "src/main/java/com/MisMascotas/backend", politica.directorio ?? "DTO", `${dto}.java`), "utf8");
  return analizarRecordJava(fuente, dto, politica, leerJava);
}

/** Lee declaraciones conocidas. No intenta inferir la lógica de un creador JSON personalizado. */
export function analizarRecordJava(texto: string, dto: string, politica: Politica,
  resolver?: (dto: string, politica: Politica) => Campo[]): Campo[] {
  const fuente = texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  if (/JsonCreator.Mode.DELEGATING/.test(fuente) && !politica.creadorDelegado) {
    throw new Error("Revisar creador delegado de " + dto);
  }
  const record = new RegExp(`record\\s+${dto}\\s*\\(`).exec(fuente);
  if (!record) throw new Error(`DTO no soportado (se esperaba record): ${dto}`);
  const inicio = record.index + record[0].length - 1;
  const cuerpo = fuente.slice(inicio + 1, cierre(fuente, inicio));
  // Se separan componentes sin dividir comas dentro de anotaciones.
  const componentes: string[] = [];
  let desde = 0;
  for (let i = 0; i < cuerpo.length; i++) {
    if (cuerpo[i] === "(") i = cierre(cuerpo, i);
    else if (cuerpo[i] === ",") { componentes.push(cuerpo.slice(desde, i)); desde = i + 1; }
  }
  componentes.push(cuerpo.slice(desde));
  const tipos: Record<string, string> = { String: "string", UUID: "string", Instant: "string", LocalDate: "string",
    boolean: "boolean", Boolean: "boolean", int: "number", Integer: "number", long: "number", Long: "number",
    BigDecimal: "number", Double: "number", double: "number" };
  const campos = componentes.filter((componente) => !/@JsonIgnore\b/.test(componente)).map((componente) => {
    const partes = /^(\w+(?:<\s*\w+\s*>)?)\s+(\w+)$/.exec(sinAnotaciones(componente));
    if (!partes) throw new Error(`Componente Java no soportado: ${componente}`);
    const declaracionTipo = partes[1]!;
    const lista = /^List<\s*(\w+)\s*>$/.exec(declaracionTipo);
    const tipo = lista?.[1] ?? declaracionTipo;
    const nombre = partes[2]!;
    const objeto = politica.objetos?.[nombre];
    if (!tipos[tipo] && (!objeto || objeto.dto !== tipo || !resolver)) {
      throw new Error(`Componente Java no soportado: ${componente}`);
    }
    if (/@JsonProperty/.test(componente)) throw new Error("Revisar renombrado JSON del componente " + nombre);
    const omiteNull = /@JsonInclude\(JsonInclude.Include.NON_NULL\)/.test(componente);
    if (/@JsonInclude/.test(componente) && !omiteNull) throw new Error("Política JsonInclude no soportada: " + nombre);
    const obligatorio = /@Not(?:Null|Blank|Empty)\b/.test(componente) || /^(boolean|int|long|double)$/.test(tipo) || Boolean(politica.obligatorios?.includes(nombre));
    const elemento: Campo = { nombre: "elemento", tipos: [tipos[tipo] ?? "object"], nullable: false, opcional: false, ...(objeto ? { variantes: [resolver!(objeto.dto, objeto)] } : {}) };
    return { nombre, tipos: [lista ? "array" : tipos[tipo] ?? "object"],
      nullable: politica.solicitud ? !obligatorio && !politica.sinNull?.includes(nombre) : !omiteNull && Boolean(politica.nulos?.includes(nombre)),
      opcional: politica.solicitud ? !obligatorio : omiteNull,
      ...(lista ? { elemento } : objeto ? { variantes: [resolver!(objeto.dto, objeto)] } : {}) };
  });
  const propiedades = [...fuente.matchAll(/@JsonProperty\("([^"]+)"\)/g)].map((m) => m[1]).sort();
  if (propiedades.length && JSON.stringify(propiedades) !== JSON.stringify(campos.map((c) => c.nombre).sort())) {
    throw new Error("Cambió el creador JSON; revisar el lector de " + dto);
  }
  const fueraDelRecord = fuente.slice(0, inicio) + fuente.slice(cierre(fuente, inicio) + 1);
  if (/@JsonInclude/.test(fueraDelRecord)) {
    if (politica.inclusionNull !== "NON_NULL" || !/@JsonInclude\(JsonInclude.Include.NON_NULL\)/.test(fueraDelRecord)) {
      throw new Error("Revisar política JsonInclude fuera de componentes: " + dto);
    }
  } else if (politica.inclusionNull) throw new Error("Cambió la política JsonInclude de " + dto);
  return campos;
}

function leerTs(archivo: string, alias: string, locales: string[]): Campo[][] {
  const fuente = programa.getSourceFile(path.resolve(archivo));
  if (!fuente) throw new Error("No se encontró " + archivo);
  const declaracion = fuente.statements.find((n): n is ts.TypeAliasDeclaration => ts.isTypeAliasDeclaration(n) && n.name.text === alias);
  if (!declaracion) throw new Error("No se encontró el alias " + alias);
  const tipo = comprobador.getTypeAtLocation(declaracion);
  return camposTs(tipo, declaracion, locales);
}

function camposTs(tipo: ts.Type, declaracion: ts.Node, locales: string[] = [], nivel = 0): Campo[][] {
  if (nivel > 6) throw new Error("Objeto de contrato demasiado profundo");
  return (tipo.isUnion() ? tipo.types : [tipo]).map((variante) => comprobador.getPropertiesOfType(variante)
    .filter((propiedad) => !locales.includes(propiedad.name)).map((propiedad) => {
      const tipoCampo = comprobador.getTypeOfSymbolAtLocation(propiedad, declaracion);
      const partes = tipoCampo.isUnion() ? tipoCampo.types : [tipoCampo];
      const noNulas = partes.filter((p) => !(p.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Never)));
      const arreglos = noNulas.filter((p) => comprobador.isArrayType(p));
      const objetos = noNulas.filter((p) => Boolean(p.flags & ts.TypeFlags.Object) && !comprobador.isArrayType(p));
      const tipos = noNulas.map((p) => {
        if (p.flags & ts.TypeFlags.StringLike) return "string";
        if (p.flags & ts.TypeFlags.NumberLike) return "number";
        if (p.flags & ts.TypeFlags.BooleanLike) return "boolean";
        if (comprobador.isArrayType(p)) return "array";
        if (p.flags & ts.TypeFlags.Object) return "object";
        throw new Error(`Tipo TS no soportado en ${propiedad.name}: ${comprobador.typeToString(p)}`);
      });
      const arreglo = arreglos[0];
      let elemento: Campo | undefined;
      if (arreglo) {
        const tipoElemento = comprobador.getTypeArguments(arreglo as ts.TypeReference)[0];
        if (!tipoElemento) throw new Error("Arreglo sin elemento: " + propiedad.name);
        const partesElemento = tipoElemento.isUnion() ? tipoElemento.types : [tipoElemento];
        const valores = partesElemento.filter((p) => !(p.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)));
        const tiposElemento = valores.map((p) => {
          if (p.flags & ts.TypeFlags.StringLike) return "string";
          if (p.flags & ts.TypeFlags.NumberLike) return "number";
          if (p.flags & ts.TypeFlags.BooleanLike) return "boolean";
          if (p.flags & ts.TypeFlags.Object) return "object";
          throw new Error("Elemento no soportado: " + comprobador.typeToString(p));
        });
        elemento = { nombre: "elemento", tipos: [...new Set(tiposElemento)], nullable: partesElemento.some((p) => Boolean(p.flags & ts.TypeFlags.Null)),
          opcional: false, admiteUndefined: partesElemento.some((p) => Boolean(p.flags & ts.TypeFlags.Undefined)),
          ...(tiposElemento.includes("object") ? { variantes: valores.flatMap((p) => camposTs(p, declaracion, [], nivel + 1)) } : {}) };
      }
      return { nombre: propiedad.name, tipos: [...new Set(tipos)], nullable: partes.some((p) => Boolean(p.flags & ts.TypeFlags.Null)),
        opcional: Boolean(propiedad.flags & ts.SymbolFlags.Optional), admiteUndefined: partes.some((p) => Boolean(p.flags & ts.TypeFlags.Undefined)),
        ...(elemento ? { elemento } : {}),
        ...(objetos.length ? { variantes: objetos.flatMap((objeto) => camposTs(objeto, declaracion, [], nivel + 1)) } : {}) };
    }));
}

export function validarCampo(esperado: Campo, campo: Campo | undefined, politica: Politica): void {
  if (!campo) { expect(esperado.opcional, "Falta un campo obligatorio: " + esperado.nombre).toBe(true); return; }
  expect(Boolean(campo.admiteUndefined) && !esperado.opcional, "Un campo obligatorio no puede ser undefined: " + esperado.nombre).toBe(false);
  if (politica.solicitud) {
    expect(campo.tipos.every((tipo) => esperado.tipos.includes(tipo)), "Tipo incompatible: " + esperado.nombre).toBe(true);
    expect(campo.nullable && !esperado.nullable, "Null incompatible: " + esperado.nombre).toBe(false);
    expect(campo.opcional && !esperado.opcional, "Ausencia incompatible: " + esperado.nombre).toBe(false);
  } else {
    expect(campo.tipos).toEqual(esperado.tipos);
    expect(campo.nullable).toBe(esperado.nullable);
    expect(campo.opcional).toBe(esperado.opcional);
  }
  if (campo.tipos.includes("array")) {
    if (!esperado.elemento || !campo.elemento) throw new Error("Arreglo no soportado: " + esperado.nombre);
    // La política del DTO describe los objetos que contiene la colección.
    const politicaElemento = politica.objetos?.[esperado.nombre];
    validarCampo(esperado.elemento, campo.elemento, {
      ...politica,
      ...(politicaElemento ? { objetos: { elemento: politicaElemento } } : {}),
    });
  }
  if (campo.tipos.includes("object")) {
    if (!esperado.variantes || !campo.variantes) throw new Error("Objeto no soportado: " + esperado.nombre);
    const politicaObjeto = politica.objetos?.[esperado.nombre];
    if (!politicaObjeto) throw new Error("Falta política del objeto: " + esperado.nombre);
    const java = esperado.variantes[0]!;
    validarNombres(java, campo.variantes);
    for (const variante of campo.variantes) for (const hijo of java) {
      validarCampo(hijo, variante.find((actual) => actual.nombre === hijo.nombre), politicaObjeto);
    }
  }
}

export function validarNombres(java: Campo[], variantes: Campo[][]): void {
  const nombres = [...new Set(variantes.flatMap((campos) => campos.map((campo) => campo.nombre)))].sort();
  expect(nombres).toEqual(java.map((campo) => campo.nombre).sort());
}

/** Compara declaraciones; no valida JSON real ni simula tipos inválidos. */
export function comprobarContrato(dto: string, archivo: string, alias: string, politica: Politica = {}): void {
  describe(`Contrato declarado ${dto} / ${alias}`, () => {
    const java = leerJava(dto, politica);
    const variantes = leerTs(archivo, alias, politica.locales ?? []);
    it("conserva los campos públicos JSON, sin internos ni metadatos locales", () => validarNombres(java, variantes));
    for (const esperado of java) {
      it(`${esperado.nombre}: tipo JSON, null y ausencia compatibles`, () => {
        for (const variante of variantes) {
          validarCampo(esperado, variante.find((actual) => actual.nombre === esperado.nombre), politica);
        }
      });
    }
  });
}
