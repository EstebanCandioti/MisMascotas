import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { apiRequest, configureApiAuth } from "@/lib/api/api-client";
import { getPhoto } from "@/features/photos/api";
import type { StoredAuthSession } from "@/lib/auth/session-storage";
import { foto } from "../compartido/datos";
import { diferida } from "../mascotas/datos";
vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.prueba" }));
let sesion: StoredAuthSession;
const renovar = vi.fn<(refresh: string) => Promise<StoredAuthSession>>();
const expirar = vi.fn();
let desconectar: () => void;
beforeEach(() => {
  sesion = { accessToken: "acceso-ficticio", refreshToken: "refresh-ficticio", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" };
  renovar.mockReset(); expirar.mockReset();
  desconectar = configureApiAuth({ getSession: () => sesion, refreshSession: renovar, onSessionExpired: expirar });
});
afterEach(() => { desconectar(); });
it("H01: getPhoto transmite el mismo signal al fetch GET sin cuerpo", async () => {
  const controlador = new AbortController(); const enviar = vi.fn(async () => Response.json(foto)); vi.stubGlobal("fetch", enviar);
  expect(await getPhoto(foto.idFoto, controlador.signal)).toEqual(foto);
  const [ruta, opciones] = vi.mocked(fetch).mock.calls[0]!;
  expect(ruta).toBe("https://api.prueba/fotos/" + foto.idFoto);
  expect(opciones?.method ?? "GET").toBe("GET"); expect(opciones?.body).toBeUndefined(); expect(opciones?.signal).toBe(controlador.signal);
  expect(renovar).not.toHaveBeenCalled(); expect(expirar).not.toHaveBeenCalled();
});
it.each(["GET","HEAD"])("H01: lectura %s cancelada antes de empezar no consulta ni renueva", async (method) => {
  const controlador = new AbortController(); controlador.abort(); const enviar = vi.fn(); vi.stubGlobal("fetch", enviar);
  await expect(apiRequest("/fotos/foto", { method, authenticated: true, signal: controlador.signal })).rejects.toMatchObject({ name: "AbortError" });
  expect(enviar).not.toHaveBeenCalled(); expect(renovar).not.toHaveBeenCalled(); expect(expirar).not.toHaveBeenCalled();
});
it("H01: abortar fetch pendiente conserva AbortError y no lo convierte en error de red", async () => {
  const controlador = new AbortController();
  const enviar = vi.fn<typeof fetch>(async (...[, opciones]) => new Promise((...[, reject]) => {
    opciones!.signal!.addEventListener("abort", () => reject(opciones!.signal!.reason), { once: true });
  }));
  vi.stubGlobal("fetch", enviar);
  const pedido = getPhoto(foto.idFoto, controlador.signal);
  await waitFor(() => expect(enviar).toHaveBeenCalledOnce()); controlador.abort();
  await expect(pedido).rejects.toBe(controlador.signal.reason); expect(renovar).not.toHaveBeenCalled(); expect(expirar).not.toHaveBeenCalled();
});
it("H01: cancelación durante la lectura del cuerpo descarta el resultado", async () => {
  const controlador = new AbortController(); const cuerpo = diferida<string>(); const respuesta = Response.json(foto);
  const leer = vi.spyOn(respuesta, "text").mockImplementation(() => cuerpo.promesa);
  vi.stubGlobal("fetch", vi.fn(async () => respuesta));
  const pedido = getPhoto(foto.idFoto, controlador.signal);
  await waitFor(() => expect(leer).toHaveBeenCalledOnce()); controlador.abort(); cuerpo.resolver(JSON.stringify(foto));
  await expect(pedido).rejects.toMatchObject({ name: "AbortError" }); expect(expirar).not.toHaveBeenCalled();
});
it("H01: un 401 recibido por una lectura ya cancelada no renueva ni reintenta", async () => {
  const controlador = new AbortController();
  const enviar = vi.fn(async () => { controlador.abort(); return new Response(null, { status: 401 }); }); vi.stubGlobal("fetch", enviar);
  await expect(getPhoto(foto.idFoto, controlador.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(enviar).toHaveBeenCalledOnce(); expect(renovar).not.toHaveBeenCalled(); expect(expirar).not.toHaveBeenCalled();
});
it("H01: cancelar una lectura no aborta la renovación compartida ni otra lectura", async () => {
  sesion = { ...sesion, accessTokenExpiraEn: "2000-01-01T00:00:00Z" };
  const renovacion = diferida<StoredAuthSession>();
  renovar.mockImplementation(async () => { sesion = await renovacion.promesa; return sesion; });
  const enviar = vi.fn(async () => Response.json(foto)); vi.stubGlobal("fetch", enviar);
  const primera = new AbortController(); const segunda = new AbortController();
  const pedidoA = getPhoto(foto.idFoto, primera.signal); const rechazoA = expect(pedidoA).rejects.toMatchObject({ name: "AbortError" });
  const pedidoB = getPhoto(foto.idFoto, segunda.signal);
  await waitFor(() => expect(renovar).toHaveBeenCalledOnce()); primera.abort();
  renovacion.resolver({ ...sesion, accessToken: "nuevo", accessTokenExpiraEn: "2099-01-01T00:00:00Z" });
  await rechazoA; expect(await pedidoB).toEqual(foto); expect(segunda.signal.aborted).toBe(false);
  expect(enviar).toHaveBeenCalledOnce(); expect(expirar).not.toHaveBeenCalled();
});
it.each([403,404,500])("H02: error vigente %s de un GET conserva el error backend", async (status) => {
  const controlador = new AbortController();
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ codigo: "RECHAZO_QA", mensaje: "Error vigente", timestamp: "2026-12-07T18:00:00Z" }, { status })));
  await expect(getPhoto(foto.idFoto, controlador.signal)).rejects.toMatchObject({ kind: "backend", status, code: "RECHAZO_QA", message: "Error vigente" });
  expect(renovar).not.toHaveBeenCalled(); expect(expirar).not.toHaveBeenCalled();
});
