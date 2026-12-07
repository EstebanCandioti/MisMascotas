import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { exportarHistorialClinico } from "@/features/clinical-events/api";
import { configureApiAuth } from "@/lib/api/api-client";
import { diferida, ID_MASCOTA } from "../mascotas/datos";
vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.prueba" }));
const sesion = { accessToken: "acceso-ficticio", refreshToken: "refresh-ficticio", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" };
const renovar = vi.fn(async () => { sesion.accessToken = "acceso-nuevo"; return { ...sesion }; });
const expirar = vi.fn();
let desconectar: () => void;
beforeEach(() => {
  sesion.accessToken = "acceso-ficticio";
  renovar.mockClear(); expirar.mockClear();
  desconectar = configureApiAuth({ getSession: () => sesion, refreshSession: renovar, onSessionExpired: expirar });
});
afterEach(() => desconectar());
const bytes = new Uint8Array([37, 80, 68, 70, 45, 0, 128, 255]);
const pdf = () => new Response(bytes, { headers: { "Content-Type": "application/pdf" } });

it("exporta como Blob sin alterar bytes, sin filtros ni body y con Bearer", async () => {
  const enviar = vi.fn<typeof fetch>(async () => pdf()); vi.stubGlobal("fetch", enviar);
  const documento = await exportarHistorialClinico("id/con ?#");
  expect(documento.type).toBe("application/pdf");
  expect(new Uint8Array(await documento.arrayBuffer())).toEqual(bytes);
  const [ruta, opciones] = enviar.mock.calls[0]!;
  expect(ruta).toBe("https://api.prueba/mascotas/id%2Fcon%20%3F%23/historial-clinico/pdf");
  expect(opciones?.method ?? "GET").toBe("GET"); expect(opciones?.body).toBeUndefined();
  expect(new Headers(opciones?.headers).get("Accept")).toBe("application/pdf");
  expect(new Headers(opciones?.headers).get("Authorization")).toBe("Bearer acceso-ficticio");
  expect(new Headers(opciones?.headers).has("Content-Type")).toBe(false);
  expect(opciones).not.toHaveProperty("formatoRespuesta");
});

it.each([[400,"ERROR_VALIDACION"], [403,"ACCESO_DENEGADO"], [404,"RECURSO_NO_ENCONTRADO"], [409,"HISTORIAL_SIN_REGISTROS"], [500,"ERROR_INTERNO"]])("error HTTP %s conserva el JSON y no lo convierte en archivo", async (status, codigo) => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ codigo, mensaje: "No se puede exportar", timestamp: "2026-12-07T15:00:00Z" }, { status: Number(status) })));
  await expect(exportarHistorialClinico(ID_MASCOTA)).rejects.toMatchObject({ status, code: codigo, message: "No se puede exportar" });
  expect(renovar).not.toHaveBeenCalled(); expect(expirar).not.toHaveBeenCalled();
});

it("401 renueva una vez y el reintento conserva el modo binario", async () => {
  const enviar = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 401 })).mockResolvedValueOnce(pdf());
  vi.stubGlobal("fetch", enviar);
  const documento = await exportarHistorialClinico(ID_MASCOTA);
  expect(new Uint8Array(await documento.arrayBuffer())).toEqual(bytes);
  expect(renovar).toHaveBeenCalledExactlyOnceWith("refresh-ficticio"); expect(enviar).toHaveBeenCalledTimes(2);
  expect(new Headers(enviar.mock.calls[1]![1]?.headers).get("Authorization")).toBe("Bearer acceso-nuevo");
  expect(expirar).not.toHaveBeenCalled();
});

it("un segundo 401 no entra en bucle y cierra la sesión", async () => {
  const enviar = vi.fn(async () => Response.json({ codigo: "NO_AUTENTICADO", mensaje: "Sin acceso", timestamp: "2026-12-07T15:00:00Z" }, { status: 401 }));
  vi.stubGlobal("fetch", enviar);
  await expect(exportarHistorialClinico(ID_MASCOTA)).rejects.toMatchObject({ status: 401, kind: "session-expired" });
  expect(renovar).toHaveBeenCalledOnce(); expect(enviar).toHaveBeenCalledTimes(2); expect(expirar).toHaveBeenCalledOnce();
});

it("cancelar antes de empezar no envía solicitudes", async () => {
  const consulta = new AbortController(); consulta.abort(); const enviar = vi.fn(); vi.stubGlobal("fetch", enviar);
  await expect(exportarHistorialClinico(ID_MASCOTA, consulta.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(enviar).not.toHaveBeenCalled();
});

it("cancelar mientras se recibe el Blob descarta el resultado", async () => {
  const consulta = new AbortController(); const respuesta = pdf(); const cuerpo = diferida<Blob>();
  const leer = vi.spyOn(respuesta, "blob").mockImplementation(() => cuerpo.promesa);
  vi.stubGlobal("fetch", vi.fn(async () => respuesta));
  const solicitud = exportarHistorialClinico(ID_MASCOTA, consulta.signal);
  const rechazo = expect(solicitud).rejects.toMatchObject({ name: "AbortError" });
  await waitFor(() => expect(leer).toHaveBeenCalledOnce()); consulta.abort(); cuerpo.resolver(await pdf().blob()); await rechazo;
  expect(renovar).not.toHaveBeenCalled();
});
