import { describe, expect, it } from "vitest";
import { analizarRecordJava, validarCampo, validarNombres, type Campo, type Politica } from "../compartido/contratos";

const texto: Campo = { nombre: "nombre", tipos: ["string"], nullable: false, opcional: false };
const objeto: Campo = { nombre: "imagen", tipos: ["object"], nullable: false, opcional: true,
  variantes: [[{ nombre: "tipo", tipos: ["string"], nullable: false, opcional: false },
    { nombre: "url", tipos: ["string"], nullable: true, opcional: true }]] };
const politica: Politica = { solicitud: true, objetos: { imagen: { dto: "ImagenDTO", solicitud: true } } };

describe("El lector de contratos falla ante cambios incompatibles", () => {
  it("lee el campo requerido y excluye metadatos internos", () => {
    expect(analizarRecordJava("record Ejemplo(@NotBlank String nombre, @JsonIgnore boolean interno) {}", "Ejemplo", { solicitud: true })).toEqual([texto]);
  });
  it("requiere una política explícita y el resolver para objetos Java", () => {
    expect(() => analizarRecordJava("record Ejemplo(ImagenDTO imagen) {}", "Ejemplo", {})).toThrow(/no soportado/);
    const campos = analizarRecordJava("record Ejemplo(ImagenDTO imagen) {}", "Ejemplo", politica, () => objeto.variantes![0]!);
    expect(campos[0]?.tipos).toEqual(["object"]); expect(campos[0]?.variantes).toEqual(objeto.variantes);
  });
  it("no tolera una clase o estructura Java desconocida", () => {
    expect(() => analizarRecordJava("class Ejemplo {}", "Ejemplo", {})).toThrow(/record/);
    expect(() => analizarRecordJava("record Ejemplo(Map<String> nombre) {}", "Ejemplo", {})).toThrow(/no soportado/);
  });
  it("no omite un creador delegado ni una inclusión de null sin revisión", () => {
    expect(() => analizarRecordJava("record Ejemplo(String nombre) { @JsonCreator(mode = JsonCreator.Mode.DELEGATING) static Ejemplo crear() {} }", "Ejemplo", {})).toThrow(/delegado/);
    expect(() => analizarRecordJava("@JsonInclude(JsonInclude.Include.NON_NULL) record Ejemplo(String nombre) {}", "Ejemplo", {})).toThrow(/JsonInclude/);
  });
  it.each([
    undefined,
    { ...texto, tipos: ["number"] },
    { ...texto, nullable: true },
    { ...texto, opcional: true },
  ])("detecta falta, tipo, null o ausencia incompatible: %j", (actual) => {
    expect(() => validarCampo(texto, actual, { solicitud: true })).toThrow();
  });
  it("detecta campos borrados y agregados, incluidos los objetos", () => {
    expect(() => validarNombres([texto], [[]])).toThrow();
    expect(() => validarNombres([texto], [[texto, { ...texto, nombre: "extra" }]])).toThrow();
    expect(() => validarCampo(objeto, { ...objeto, variantes: [[{ nombre: "tipo", tipos: ["number"], nullable: false, opcional: false }]] }, politica)).toThrow();
  });
  it("compara las variantes reales del campo, no un alias desconectado", () => {
    const valido: Campo = { ...objeto, variantes: [[{ nombre: "tipo", tipos: ["string"], nullable: false, opcional: false }],
      [{ nombre: "tipo", tipos: ["string"], nullable: false, opcional: false }, { nombre: "url", tipos: ["string"], nullable: false, opcional: false }]] };
    expect(() => validarCampo(objeto, valido, politica)).not.toThrow();
    const invalido: Campo = { ...objeto, variantes: [[{ ...texto, nombre: "otro" }]] };
    expect(() => validarCampo(objeto, invalido, politica)).toThrow();
  });
});

it("lee colecciones de UUID y detecta elementos incompatibles", () => {
  const [lista] = analizarRecordJava("record Ejemplo(@NotEmpty List<@NotNull UUID> mascotaIds) {}", "Ejemplo", { solicitud: true });
  expect(lista?.tipos).toEqual(["array"]);
  expect(lista?.elemento?.tipos).toEqual(["string"]);
  expect(() => validarCampo(lista!, { ...lista!, elemento: { ...lista!.elemento!, tipos: ["number"] } }, { solicitud: true })).toThrow();
  expect(() => validarCampo(lista!, { ...lista!, elemento: { ...lista!.elemento!, nullable: true } }, { solicitud: true })).toThrow();
});
it("compara campos de cada objeto de una colección", () => {
  const opciones: Politica = { objetos: { mascotas: { dto: "MascotaDTO" } } };
  const [lista] = analizarRecordJava("record Ejemplo(List<MascotaDTO> mascotas) {}", "Ejemplo", opciones, () => [texto]);
  expect(() => validarCampo(lista!, lista!, opciones)).not.toThrow();
  const elemento = { ...lista!.elemento!, variantes: [[{ ...texto, tipos: ["number"] }]] };
  expect(() => validarCampo(lista!, { ...lista!, elemento }, opciones)).toThrow();
});
