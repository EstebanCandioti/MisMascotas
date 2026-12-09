import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useDetalleInvitacion } from "@/features/cuidado-compartido/use-detalle-invitacion";
import { configureApiAuth } from "@/lib/api/api-client";
import { diferida } from "../mascotas/datos";
vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.lectura.test" }));
const A = "10000000-0000-4000-8000-000000000001";
const B = "10000000-0000-4000-8000-000000000002";
const sesion = { accessToken: "acceso", refreshToken: "refresh", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" };
let desconectar: () => void;
beforeEach(() => { desconectar = configureApiAuth({ getSession: () => sesion, refreshSession: vi.fn(async () => sesion), onSessionExpired: vi.fn() }); });
afterEach(() => desconectar());
function Lector({ id }: { id: string }) { const detalle = useDetalleInvitacion(id); return <output>{detalle.estado}:{detalle.invitacion?.idInvitacion ?? detalle.error?.message ?? ""}</output>; }
const invitacion = (id: string) => ({ idInvitacion: id, propietarioId: "otro", nombrePropietario: "Ana QA", emailInvitado: "qa@example.test", perfil: "Familia", estado: "PENDIENTE", creadoEn: "2026-12-05T18:00:00Z", expiraEn: "2026-12-07T18:00:00Z" });
it.each([200, 403, 500])("LEC01: respuesta tardía %s de A no reemplaza el detalle de B", async (status) => {
  const pendiente = diferida<Response>(); let signal: AbortSignal | null | undefined;
  const enviar = vi.fn<typeof fetch>(async (url, opciones) => {
    expect(opciones?.method ?? "GET").toBe("GET"); expect(opciones?.body).toBeUndefined();
    if (String(url).endsWith(A)) { signal = opciones?.signal; return pendiente.promesa; }
    return Response.json(invitacion(B));
  });
  vi.stubGlobal("fetch", enviar); const vista = render(<Lector key={A} id={A} />);
  await waitFor(() => expect(enviar).toHaveBeenCalledTimes(1));
  vista.rerender(<Lector key={B} id={B} />);
  expect(signal?.aborted).toBe(true); await screen.findByText(`listo:${B}`);
  await act(async () => pendiente.resolver(Response.json(status === 200 ? invitacion(A) : { codigo: "RECHAZO_QA", mensaje: "Error anterior", timestamp: "2026-12-05T18:00:00Z" }, { status })));
  expect(screen.getByText(`listo:${B}`)).toBeDefined(); expect(enviar).toHaveBeenCalledTimes(2);
});
it("LEC02: desmontar cancela la lectura de la identidad anterior", async () => {
  const pendiente = diferida<Response>(); let signal: AbortSignal | null | undefined;
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async (url, opciones) => { expect(String(url)).toContain(A); signal = opciones?.signal; return pendiente.promesa; }));
  const vista = render(<Lector id={A} />); await waitFor(() => expect(signal).toBeDefined()); vista.unmount();
  expect(signal?.aborted).toBe(true); await act(async () => pendiente.resolver(Response.json(invitacion(A))));
  expect(screen.queryByRole("status")).toBeNull();
});
