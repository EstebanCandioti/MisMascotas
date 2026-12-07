import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AVATARES_MASCOTAS, buscarAvatar } from "@/features/pets/avatar-catalog";

const backend = path.resolve(process.env.FRONTEND_BACKEND_DIR ?? process.env.MASCOTAS_BACKEND_DIR ?? "../backend");
const referencia: { id: string; nombre: string }[] = JSON.parse(readFileSync(path.join(backend, "src/main/resources/catalogos/avatares-mascotas.json"), "utf8"));

describe("Catálogo de avatares contra el backend publicado", () => {
  it("coincide en IDs y etiquetas, sin depender del orden ni fijar la cantidad para siempre", () => {
    const ordenar = (datos: { id: string; nombre: string }[]) => datos.map(({ id, nombre }) => ({ id, nombre })).sort((a, b) => a.id.localeCompare(b.id));
    expect(ordenar(AVATARES_MASCOTAS)).toEqual(ordenar(referencia));
    expect(referencia.length).toBeGreaterThan(1);
  });
  it("no tiene IDs o nombres vacíos, repetidos ni IDs fuera de longitud", () => {
    for (const catalogo of [referencia, AVATARES_MASCOTAS]) {
      expect(new Set(catalogo.map((a) => a.id)).size).toBe(catalogo.length);
      for (const avatar of catalogo) {
        expect(avatar.id.trim().length).toBeGreaterThan(0); expect(avatar.id.length).toBeLessThanOrEqual(64);
        expect(avatar.nombre.trim().length).toBeGreaterThan(0);
      }
    }
  });
  it.each(AVATARES_MASCOTAS)("$id tiene un SVG local válido y etiqueta accesible", (avatar) => {
    expect(avatar.recurso).toMatch(/^\/avatares\/[a-z0-9-]+\.svg$/);
    const recurso = path.resolve("public", "." + avatar.recurso);
    expect(recurso.startsWith(path.resolve("public/avatares") + path.sep)).toBe(true);
    expect(existsSync(recurso)).toBe(true);
    const svg = new DOMParser().parseFromString(readFileSync(recurso, "utf8"), "image/svg+xml");
    expect(svg.querySelector("parsererror")).toBeNull(); expect(svg.documentElement.tagName).toBe("svg");
    expect(svg.querySelector("title")?.textContent).toBe(avatar.nombre);
    expect(buscarAvatar(avatar.id)?.recurso).toBe(avatar.recurso);
  });
  it.each([null, undefined, "desconocido", "../foto.svg", "https://ajeno.test/a.svg", "__proto__"])("un ID no permitido no construye rutas: %s", (id) => {
    expect(buscarAvatar(id)).toBeUndefined();
  });
});
