import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { configureApiAuth } from "@/lib/api/api-client";

const sesion = { accessToken: "acceso-ficticio", refreshToken: "renovacion-ficticia", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" };
let desconectar: () => void;
beforeEach(() => { desconectar = configureApiAuth({ getSession: () => sesion, refreshSession: vi.fn(async () => sesion), onSessionExpired: vi.fn() }); });
afterEach(() => desconectar());

type Caso = { nombre: string; llamar: () => Promise<unknown>; ruta: string; metodo?: string; cuerpo?: unknown;
  respuesta?: unknown; estado?: number; token?: string | null };

export function probarHttp(caso: Caso): void {
  it(caso.nombre, async () => {
    const estado = caso.estado ?? 200;
    const fetchSimulado = vi.fn<typeof fetch>(async () => estado === 204 ? new Response(null, { status: 204 }) : Response.json(caso.respuesta, { status: estado }));
    vi.stubGlobal("fetch", fetchSimulado);
    expect(await caso.llamar()).toEqual(caso.respuesta);
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
    const [url, opciones] = fetchSimulado.mock.calls[0]!;
    expect(url).toBe("https://api.prueba" + caso.ruta);
    expect(opciones?.method ?? "GET").toBe(caso.metodo ?? "GET");
    expect(opciones?.body === undefined ? undefined : JSON.parse(String(opciones.body))).toEqual(caso.cuerpo);
    expect(new Headers(opciones?.headers).get("Authorization")).toBe(caso.token === null ? null : `Bearer ${caso.token ?? "acceso-ficticio"}`);
  });
}

export function probarErrores(llamar: () => Promise<unknown>): void {
  it.each([400, 403, 404, 409, 500])("HTTP %s conserva código y mensaje, sin devolver éxito", async (estado) => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ codigo: "RECHAZO_CONTROLADO", mensaje: "Operación rechazada", timestamp: "2026-12-05T18:00:00Z" }, { status: estado })));
    await expect(llamar()).rejects.toMatchObject({ status: estado, code: "RECHAZO_CONTROLADO", message: "Operación rechazada" });
  });
  it("una desconexión informa un error de red", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Sin red"); }));
    await expect(llamar()).rejects.toMatchObject({ kind: "network" });
  });
}
