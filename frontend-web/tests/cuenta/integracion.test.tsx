import { type ComponentProps } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import SettingsPage from "@/app/(authenticated)/configuracion/page";
import { AuthProvider } from "@/features/auth/auth-context";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { readSession, saveSession } from "@/lib/auth/session-storage";
import { prepararDialogoNativo } from "./preparacion-dialogo";

const { reemplazarRuta } = vi.hoisted(() => ({ reemplazarRuta: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/configuracion", useRouter: () => ({ replace: reemplazarRuta }) }));
vi.mock("next/link", () => ({ default: ({ children, ...propiedades }: ComponentProps<"a">) => <a {...propiedades}>{children}</a> }));
vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.prueba" }));
prepararDialogoNativo();

const sesion = { accessToken: "acceso-qa", refreshToken: "refresh-qa", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" };

async function abrirConfiguracion(responderDelete: () => Promise<Response>, esPremium = false) {
  saveSession(sesion);
  const enviar = vi.fn<typeof fetch>(async (url, opciones) => {
    const ruta = String(url).replace("https://api.prueba", "");
    if (ruta === "/usuario/me" && opciones?.method === "DELETE") return responderDelete();
    if (ruta === "/usuario/me") return Response.json({ idUsuario: "cuenta-qa", nombre: "Cuenta QA", email: "qa@example.test", esPremium });
    if (ruta === "/cuidado-compartido/me") return Response.json({ cuidadosRecibidos: [] });
    if (ruta === "/mascotas") return Response.json([]);
    throw new Error("Solicitud inesperada: " + ruta);
  });
  vi.stubGlobal("fetch", enviar);
  const usuario = userEvent.setup();
  render(<AuthProvider><AuthenticatedShell><SettingsPage /></AuthenticatedShell></AuthProvider>);
  const opcion = await screen.findByRole("button", { name: "Desactivar cuenta" });
  // La ubicación acordada es debajo de Cerrar sesión.
  const cerrarSesion = screen.getByRole("button", { name: "Cerrar sesión" });
  expect(Boolean(cerrarSesion.compareDocumentPosition(opcion) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  await usuario.click(opcion);
  const dialogo = screen.getByRole("dialog");
  await usuario.type(within(dialogo).getByRole("textbox"), "desactivar");
  return { usuario, dialogo, enviar };
}

for (const esPremium of [false, true]) {
  it(`WEB-AUT-04: un 204 limpia la sesión ${esPremium ? "Premium" : "Free"} y vuelve al login sin leer JSON`, async () => {
    let completar!: (respuesta: Response) => void;
    const pendiente = new Promise<Response>((resolve) => { completar = resolve; });
    const { usuario, dialogo, enviar } = await abrirConfiguracion(() => pendiente, esPremium);
    await usuario.click(within(dialogo).getByRole("button", { name: "Desactivar cuenta" }));
    // Mientras el servidor no confirmó, el acceso y el modal se conservan.
    expect(readSession()).toEqual(sesion);
    expect(screen.queryByText("Tu cuenta fue desactivada.")).toBeNull();
    expect(dialogo.getAttribute("aria-busy")).toBe("true");
    const respuesta = new Response(null, { status: 204 });
    const leerJson = vi.spyOn(respuesta, "json");
    await act(async () => completar(respuesta));
    await waitFor(() => expect(readSession()).toBeNull());
    expect(await screen.findByRole("heading", { name: "Iniciar sesión" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Tu cuenta fue desactivada.");
    expect(reemplazarRuta).toHaveBeenCalledWith("/login");
    expect(leerJson).not.toHaveBeenCalled();
    const llamadas = enviar.mock.calls;
    expect(llamadas.filter(([, opciones]) => opciones?.method === "DELETE")).toHaveLength(1);
    expect(llamadas.some(([url]) => String(url).endsWith("/auth/logout"))).toBe(false);
  });
}

it.each([
  [409, "DESACTIVACION_NO_CONFIRMADA", "Tu cuenta sigue activa"],
  [500, "ERROR_INTERNO", "No se pudo completar la desactivación"],
])("WEB-AUT-04: HTTP %s conserva el acceso y permite reintentar hasta recibir 204", async (estado, codigo, mensaje) => {
  let intentos = 0;
  const { usuario, dialogo } = await abrirConfiguracion(async () => {
    intentos++;
    return intentos === 1
      ? Response.json({ codigo, mensaje: "Desactivación rechazada por QA", timestamp: "2026-12-05T18:00:00Z" }, { status: estado })
      : new Response(null, { status: 204 });
  });
  await usuario.click(within(dialogo).getByRole("button", { name: "Desactivar cuenta" }));
  expect((await screen.findByRole("alert")).textContent).toContain(mensaje);
  expect(readSession()).toEqual(sesion);
  expect(screen.getByRole("heading", { name: "Configuración" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Iniciar sesión" })).toBeNull();
  expect(screen.queryByText("Tu cuenta fue desactivada.")).toBeNull();
  expect(dialogo.hasAttribute("open")).toBe(true);
  expect((within(dialogo).getByRole("textbox") as HTMLInputElement).disabled).toBe(false);
  expect((within(dialogo).getByRole("button", { name: "Cancelar" }) as HTMLButtonElement).disabled).toBe(false);
  expect(intentos).toBe(1);
  await usuario.click(within(dialogo).getByRole("button", { name: "Desactivar cuenta" }));
  expect(await screen.findByText("Tu cuenta fue desactivada.")).toBeTruthy();
  expect(readSession()).toBeNull();
  expect(intentos).toBe(2);
});

it("una desconexión mantiene el diálogo y la sesión sin afirmar el resultado de la operación", async () => {
  const { usuario, dialogo } = await abrirConfiguracion(async () => { throw new TypeError("Conexión interrumpida"); });
  await usuario.click(within(dialogo).getByRole("button", { name: "Desactivar cuenta" }));
  expect((await screen.findByRole("alert")).textContent).toContain("No pudimos confirmar si la cuenta se desactivó");
  expect(readSession()).toEqual(sesion);
  expect(screen.queryByText("Tu cuenta fue desactivada.")).toBeNull();
  expect((within(dialogo).getByRole("button", { name: "Cancelar" }) as HTMLButtonElement).disabled).toBe(false);
});
