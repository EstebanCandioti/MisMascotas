import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";
const backend = path.resolve(process.env.FRONTEND_BACKEND_DIR ?? "../../PP 2/backend");
const base = path.join(backend, "src/main/java/com/MisMascotas/backend");
const java = readFileSync(path.join(base, "DTO/CuidadoCompartidoDTO.java"), "utf8");
const programa = ts.createProgram([path.resolve("features/cuidado-compartido/tipos.ts")], { strict: true, skipLibCheck: true });
const fuente = programa.getSourceFile(path.resolve("features/cuidado-compartido/tipos.ts"))!;
const comprobador = programa.getTypeChecker();
const primitivas: Record<string, string> = { UUID: "string", String: "string", Instant: "string", boolean: "boolean", Integer: "number", long: "number", Long: "number" };
const registros = ["AccesoDetalle", "InvitacionDetalle", "Cupo", "Bandeja", "Aceptacion"];
it.each(registros)("P01: %s mantiene campos, tipos y nulabilidad del contrato Java", (nombre) => {
  const componentes = new RegExp("record\\s+" + nombre + "\\s*\\(([^)]*)\\)").exec(java)?.[1];
  expect(componentes).toBeDefined();
  const esperados = componentes!.split(",").map((campo) => {
    const partes = /^\s*(\w+(?:<\w+>)?)\s+(\w+)\s*$/.exec(campo)!;
    if (!partes) throw new Error("Componente Java desconocido: " + campo);
    const [, tipo, propiedad] = partes;
    const lista = /^List<(\w+)>$/.exec(tipo!);
    const destino = lista ? lista[1] + "[]" : primitivas[tipo!] ?? (["PerfilCompartido", ...registros].includes(tipo!) ? tipo : undefined);
    if (!destino) throw new Error("Tipo Java sin revisar: " + tipo);
    return [propiedad, destino, tipo === "Integer" || tipo === "Long"];
  });
  const alias = fuente.statements.find((n): n is ts.TypeAliasDeclaration => ts.isTypeAliasDeclaration(n) && n.name.text === nombre)!;
  const propiedades = comprobador.getPropertiesOfType(comprobador.getTypeAtLocation(alias));
  expect(propiedades.map((p) => p.name).sort()).toEqual(esperados.map(([n]) => n).sort());
  for (const [nombreCampo, tipo, nullable] of esperados) {
    const simbolo = propiedades.find((p) => p.name === nombreCampo)!;
    const valor = comprobador.getTypeOfSymbolAtLocation(simbolo, alias);
    expect(Boolean(simbolo.flags & ts.SymbolFlags.Optional)).toBe(false);
    const tipos = valor.isUnion() ? valor.types : [valor];
    expect(tipos.some((t) => t.flags & ts.TypeFlags.Null)).toBe(nullable);
    const sinNull = comprobador.getNonNullableType(valor);
    expect(comprobador.typeToString(sinNull)).toBe(tipo);
  }
});
it("P01: enum HTTP mantiene exactamente Familia y Cuidador", () => {
  const enumJava = readFileSync(path.join(base, "Entity/PerfilCompartido.java"), "utf8");
  const valores = /enum PerfilCompartido\s*{([^}]*)}/.exec(enumJava)![1]!.trim().split(",").map((v) => v.trim());
  const alias = fuente.statements.find((n): n is ts.TypeAliasDeclaration => ts.isTypeAliasDeclaration(n) && n.name.text === "PerfilCompartido")!;
  const tipo = comprobador.getTypeAtLocation(alias);
  expect(tipo.isUnion() ? tipo.types.map((t) => t.isStringLiteral() ? t.value : "DESCONOCIDO") : []).toEqual(valores);
});
