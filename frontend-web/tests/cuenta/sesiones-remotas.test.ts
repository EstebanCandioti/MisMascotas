import { afterEach, expect, it, vi } from "vitest";
import { getCurrentUser, refreshAuthSession } from "@/features/auth/api";
import { configureApiAuth } from "@/lib/api/api-client";
import type { AuthSession } from "@/features/auth/types";

vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.prueba" }));
let desconectar: (() => void) | undefined;
afterEach(() => desconectar?.());

const sesionA: AuthSession = { accessToken: "acceso-a", refreshToken: "refresh-a", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" };
const errorNoAutenticado = () => Response.json({ codigo: "NO_AUTENTICADO", mensaje: "Credenciales inválidas", timestamp: "2026-12-05T18:00:00Z" }, { status: 401 });

it("una sesión revocada recibe 401, falla su refresh y deja de enviar peticiones protegidas", async () => {
  let sesionActual: AuthSession | null = { ...sesionA };
  const expirar = vi.fn(() => { sesionActual = null; });
  desconectar = configureApiAuth({ getSession: () => sesionActual, refreshSession: refreshAuthSession, onSessionExpired: expirar });
  const enviar = vi.fn<typeof fetch>(async () => errorNoAutenticado());
  vi.stubGlobal("fetch", enviar);

  await expect(getCurrentUser()).rejects.toMatchObject({ kind: "session-expired" });
  expect(sesionActual).toBeNull();
  expect(expirar).toHaveBeenCalledOnce();
  expect(enviar.mock.calls.map(([url]) => String(url))).toEqual([
    "https://api.prueba/usuario/me", "https://api.prueba/auth/refresh",
  ]);
  const consulta = enviar.mock.calls[0]![1];
  const renovacion = enviar.mock.calls[1]![1];
  expect(new Headers(consulta?.headers).get("Authorization")).toBe("Bearer acceso-a");
  expect(renovacion?.method).toBe("POST");
  expect(JSON.parse(String(renovacion?.body))).toEqual({ refreshToken: "refresh-a" });
  expect(new Headers(renovacion?.headers).has("Authorization")).toBe(false);
  await expect(getCurrentUser()).rejects.toMatchObject({ kind: "session-expired" });
  expect(enviar).toHaveBeenCalledTimes(2);
});

it("peticiones simultáneas de una sesión revocada comparten un solo refresh fallido sin entrar en bucle", async () => {
  let sesionActual: AuthSession | null = { ...sesionA };
  let completar!: (respuesta: Response) => void;
  const refreshPendiente = new Promise<Response>((resolve) => { completar = resolve; });
  const expirar = vi.fn(() => { sesionActual = null; });
  desconectar = configureApiAuth({ getSession: () => sesionActual, refreshSession: refreshAuthSession, onSessionExpired: expirar });
  const enviar = vi.fn<typeof fetch>(async (url) => String(url).endsWith("/auth/refresh") ? refreshPendiente : errorNoAutenticado());
  vi.stubGlobal("fetch", enviar);
  const resultados = Promise.allSettled([getCurrentUser(), getCurrentUser()]);
  // Se espera el POST real del cliente; no se usa un tiempo fijo como sincronización.
  await vi.waitFor(() => expect(enviar.mock.calls.filter(([url]) => String(url).endsWith("/auth/refresh"))).toHaveLength(1));
  completar(errorNoAutenticado());
  const respuestas = await resultados;
  expect(respuestas.every((respuesta) => respuesta.status === "rejected")).toBe(true);
  expect(enviar).toHaveBeenCalledTimes(3);
  expect(expirar).toHaveBeenCalledOnce();
  expect(sesionActual).toBeNull();
});

it("una cuenta ajena con sesión vigente puede renovar y consultar después de probar el rechazo de A", async () => {
  let sesionActual: AuthSession | null = { ...sesionA };
  const expirar = vi.fn(() => { sesionActual = null; });
  const renovada: AuthSession = { accessToken: "acceso-b-nuevo", refreshToken: "refresh-b-nuevo", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" };
  desconectar = configureApiAuth({
    getSession: () => sesionActual,
    refreshSession: async (token) => {
      const resultado = await refreshAuthSession(token);
      sesionActual = resultado;
      return resultado;
    },
    onSessionExpired: expirar,
  });
  const enviar = vi.fn<typeof fetch>(async (url, opciones) => {
    if (String(url).endsWith("/auth/refresh")) {
      const { refreshToken } = JSON.parse(String(opciones?.body)) as { refreshToken: string };
      return refreshToken === "refresh-b" ? Response.json(renovada) : errorNoAutenticado();
    }
    return new Headers(opciones?.headers).get("Authorization") === "Bearer acceso-b-nuevo"
      ? Response.json({ idUsuario: "b", nombre: "Cuenta B", email: "b@example.test", esPremium: false })
      : errorNoAutenticado();
  });
  vi.stubGlobal("fetch", enviar);
  await expect(getCurrentUser()).rejects.toMatchObject({ kind: "session-expired" });
  expect(expirar).toHaveBeenCalledOnce();
  // Otro navegador tiene su propio almacenamiento. Se conecta esa sesión independiente al cliente.
  sesionActual = { accessToken: "acceso-b", refreshToken: "refresh-b", tipo: "Bearer", accessTokenExpiraEn: new Date(Date.now() - 1).toISOString() };
  await expect(getCurrentUser()).resolves.toMatchObject({ idUsuario: "b" });
  expect(sesionActual).toEqual(renovada);
  expect(expirar).toHaveBeenCalledOnce();
  expect(enviar.mock.calls.map(([url]) => String(url))).toEqual([
    "https://api.prueba/usuario/me", "https://api.prueba/auth/refresh",
    "https://api.prueba/auth/refresh", "https://api.prueba/usuario/me",
  ]);
});
