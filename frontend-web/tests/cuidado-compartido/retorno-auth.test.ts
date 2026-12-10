import { expect, it } from "vitest";
import { construirRutaLogin, validarDestinoAutenticacion } from "@/lib/auth/navegacion-auth";
import configuracion from "../../next.config";

const destino = "/cuidado-compartido?invitacionId=10000000-0000-4000-8000-000000000001";
it.each([destino, "/cuidadores", "/mascotas/10000000-0000-4000-8000-000000000001", "/recordatorios", "/albumes?mascotaId=10000000-0000-4000-8000-000000000001"])("RET01: conserva el destino interno permitido %s", (ruta) => {
  expect(validarDestinoAutenticacion(ruta)).toBe(ruta);
  expect(new URL(construirRutaLogin(ruta), "https://web.test").searchParams.get("returnTo")).toBe(ruta);
});
it.each([undefined, null, "", "https://ajeno.test", "https://mismascotas.invalid/inicio", "//ajeno.test", "/\\ajeno.test", "javascript:alert(1)", "/login?returnTo=/login", "/auth/refresh", "/desconocida", "/%2f%2fajeno.test", "/%5cajeno.test", "/inicio\n", " /inicio", "/" + "a".repeat(2049)])("RET02: rechaza destino externo, ambiguo o no permitido %s", (ruta) => {
  expect(validarDestinoAutenticacion(ruta)).toBe("/inicio");
  expect(construirRutaLogin(ruta ?? "")).toBe("/login");
});
it("RET03: normaliza el destino antes de usarlo y conserva el UUID sin doble codificación", () => {
  expect(validarDestinoAutenticacion("/mascotas/../cuidado-compartido?invitacionId=abc")).toBe("/cuidado-compartido?invitacionId=abc");
  const login = new URL(construirRutaLogin(destino), "https://web.test");
  expect(validarDestinoAutenticacion(login.searchParams.get("returnTo"))).toBe(destino);
});
it("RET04: login y ambas entradas envían Referrer-Policy no-referrer", async () => {
  const cabeceras = await configuracion.headers!();
  for (const source of ["/login", "/cuidado-compartido", "/cuidadores"]) {
    expect(cabeceras.find((entrada) => entrada.source === source)?.headers).toContainEqual({ key: "Referrer-Policy", value: "no-referrer" });
  }
});
