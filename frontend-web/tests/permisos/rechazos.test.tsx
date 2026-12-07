import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { apiRequest, configureApiAuth } from "@/lib/api/api-client";
import { CuidadoCompartidoProvider, useCuidadoCompartido } from "@/features/cuidado-compartido/cuidado-compartido-context";
import { bandeja, USUARIO, vinculo } from "./datos";
vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.prueba" }));
const sesion = { accessToken: "ficticio", refreshToken: "ficticio", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" };
let desconectar: (() => void) | undefined;
afterEach(() => desconectar?.());
function Lector() { const c = useCuidadoCompartido(); return <output>{c.estado}:{c.vinculos.length}</output>; }
it.each([403, 404] as const)("PR04/PR15: rechazo %s revalida una vez, sin refresh ni repetir el DELETE", async (estado) => {
  const renovar = vi.fn(); const expirar = vi.fn();
  desconectar = configureApiAuth({ getSession: () => sesion, refreshSession: renovar, onSessionExpired: expirar });
  let lecturas = 0;
  const enviar = vi.fn<typeof fetch>(async (url, opciones) => {
    if (String(url).endsWith("/cuidado-compartido/me")) { lecturas++; return Response.json(bandeja(lecturas === 1 ? [vinculo()] : [])); }
    expect(opciones?.method).toBe("DELETE");
    return Response.json({ codigo: "ACCESO_DENEGADO", mensaje: "Rechazo de QA", timestamp: "2026-12-05T18:00:00Z" }, { status: estado });
  });
  vi.stubGlobal("fetch", enviar);
  render(<CuidadoCompartidoProvider usuarioId={USUARIO} ruta="/inicio"><Lector /></CuidadoCompartidoProvider>);
  await screen.findByText("listo:1");
  await act(async () => { await expect(apiRequest("/mascotas/m", { method: "DELETE", authenticated: true })).rejects.toMatchObject({ status: estado }); });
  await screen.findByText("listo:0");
  expect(enviar.mock.calls.filter(([, o]) => o?.method === "DELETE")).toHaveLength(1);
  expect(lecturas).toBe(2); expect(renovar).not.toHaveBeenCalled(); expect(expirar).not.toHaveBeenCalled();
});
it("PR15: un 403 de la consulta de permisos finaliza sin bucle de revalidación", async () => {
  desconectar = configureApiAuth({ getSession: () => sesion, refreshSession: vi.fn(), onSessionExpired: vi.fn() });
  const enviar = vi.fn(async () => Response.json({ codigo: "RECHAZADO", mensaje: "Rechazo", timestamp: "2026-12-05T18:00:00Z" }, { status: 403 }));
  vi.stubGlobal("fetch", enviar);
  render(<CuidadoCompartidoProvider usuarioId={USUARIO} ruta="/inicio"><Lector /></CuidadoCompartidoProvider>);
  await waitFor(() => expect(screen.getByText("error:0")).toBeDefined()); expect(enviar).toHaveBeenCalledOnce();
});
