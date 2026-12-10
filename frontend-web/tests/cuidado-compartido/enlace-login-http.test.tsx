import { useEffect, useState } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import LoginPage from "@/app/login/page";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { AuthProvider } from "@/features/auth/auth-context";
import { PantallaCuidadoCompartido } from "@/features/cuidado-compartido/pantalla-cuidado-compartido";
import { readSession, saveSession } from "@/lib/auth/session-storage";
import { usePetsController } from "@/features/pets/pets-context";
import { bandeja, USUARIO, vinculo } from "../permisos/datos";
import { mascota } from "../mascotas/datos";
import { diferida } from "../mascotas/datos";
import { prepararDialogoNativo } from "../cuenta/preparacion-dialogo";

const navegacion = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navegacion, usePathname: () => window.location.pathname, useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock("next/link", () => ({ default: (props: React.ComponentProps<"a">) => <a {...props} /> }));
vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.enlaces.test" }));
prepararDialogoNativo();
const ID = "10000000-0000-4000-8000-000000000001";
const DESTINO = `/cuidado-compartido?invitacionId=${ID}`;
const EMAIL = "destinataria@example.test";
const SESION = { accessToken: "acceso-qa", refreshToken: "refresh-qa", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" };
function MascotasVisibles() { const mascotas = usePetsController(); return <output aria-label="Mascotas visibles">{mascotas.pets.map((m) => m.nombre).join(",")}</output>; }
function Aplicacion() {
  const [ruta, setRuta] = useState(window.location.href);
  useEffect(() => { const cambiar = () => setRuta(window.location.href); window.addEventListener("popstate", cambiar); return () => window.removeEventListener("popstate", cambiar); }, []);
  return new URL(ruta).pathname === "/login" ? <LoginPage /> : <AuthenticatedShell><PantallaCuidadoCompartido /><MascotasVisibles /></AuthenticatedShell>;
}
beforeEach(() => {
  navegacion.replace.mockImplementation((ruta: string) => { window.history.replaceState(null, "", ruta); window.dispatchEvent(new PopStateEvent("popstate")); });
  window.history.replaceState(null, "", DESTINO);
});
afterEach(() => { window.history.replaceState(null, "", "/"); });
function servidor(opciones: { estado?: string; email?: string; getStatus?: number; accesoActivo?: boolean; postStatus?: number; codigo?: string; pendiente?: Promise<Response>; historica?: boolean; propietario?: boolean } = {}) {
  let email = opciones.email ?? EMAIL;
  let estado = opciones.estado ?? "PENDIENTE";
  let activo = opciones.accesoActivo ?? false;
  let sesionVencida = false;
  const invitacion = () => ({ idInvitacion: ID, propietarioId: opciones.propietario ? USUARIO : "otro", nombrePropietario: "Ana QA", emailInvitado: EMAIL, perfil: "Familia", estado, creadoEn: "2026-12-05T18:00:00Z", expiraEn: "2026-12-07T18:00:00Z" });
  const acceso = () => vinculo({ idAcceso: "20000000-0000-4000-8000-000000000002", nombrePropietario: "Ana QA", emailInvitado: EMAIL, activo });
  const error = (status: number, codigo: string) => Response.json({ codigo, mensaje: codigo === "INVITACION_EXPIRADA" ? "La invitación venció" : "Operación no permitida", timestamp: "2026-12-05T18:00:00Z" }, { status });
  const peticion = vi.fn<typeof fetch>(async (url, solicitud = {}) => {
    const ruta = new URL(String(url)).pathname;
    const metodo = solicitud.method ?? "GET";
    if (ruta === "/auth/login") { email = JSON.parse(String(solicitud.body)).email; return Response.json({ token: "preauth-qa", tipo: "Bearer", mensaje: "Código enviado", intentosRestantes: 5, reenvioDisponibleEnSegundos: 60 }); }
    if (ruta === "/auth/estado-codigo") return Response.json({ intentosRestantes: 5, reenvioDisponibleEnSegundos: 42 });
    if (ruta === "/auth/verificar-codigo") { sesionVencida = false; expect(new Headers(solicitud.headers).get("Authorization")).toBe("Bearer preauth-qa"); return Response.json(SESION); }
    if (ruta === "/auth/logout") return Response.json({});
    if (ruta === "/auth/refresh") return error(401, "NO_AUTENTICADO");
    expect(new Headers(solicitud.headers).get("Authorization")).toBe("Bearer acceso-qa");
    if (sesionVencida) return error(401, "NO_AUTENTICADO");
    if (ruta === "/usuario/me") return Response.json({ idUsuario: USUARIO, nombre: "Cuenta QA", email, esPremium: false });
    if (ruta === "/cuidado-compartido/me") return Response.json({ ...bandeja(activo ? [acceso()] : []), invitacionesRecibidas: email === EMAIL ? [invitacion()] : [] });
    if (ruta === "/mascotas") return Response.json(activo ? [mascota({ nombre: "Luna de Ana", propietarioId: "otro" })] : []);
    if (ruta.includes("/mascotas/") && metodo === "GET") return Response.json([]);
    if (ruta === `/cuidado-compartido/invitaciones/${ID}`) {
      expect(metodo).toBe("GET"); expect(solicitud.body).toBeUndefined();
      if (opciones.getStatus) return error(opciones.getStatus, "RECHAZO_QA");
      return email === EMAIL || opciones.propietario ? Response.json(invitacion()) : error(403, "ACCESO_DENEGADO");
    }
    if (ruta.endsWith("/aceptar") || ruta.endsWith("/rechazar")) {
      expect(metodo).toBe("POST"); expect(solicitud.body).toBeUndefined();
      if (opciones.pendiente) return opciones.pendiente;
      if (opciones.postStatus) {
        if (opciones.postStatus === 410) estado = "EXPIRADA";
        if (opciones.postStatus === 409) estado = "CANCELADA";
        return error(opciones.postStatus, opciones.codigo ?? "INVITACION_NO_PENDIENTE");
      }
      estado = ruta.endsWith("/aceptar") ? "ACEPTADA" : "RECHAZADA";
      activo = estado === "ACEPTADA" && !opciones.historica;
      return Response.json(estado === "ACEPTADA" ? { invitacion: invitacion(), acceso: acceso() } : invitacion());
    }
    throw new Error(`Solicitud inesperada: ${metodo} ${ruta}`);
  });
  vi.stubGlobal("fetch", peticion);
  return { peticion, vencerSesion: () => { sesionVencida = true; } };
}
function montar(autenticada = true) { if (autenticada) saveSession(SESION); return render(<AuthProvider><Aplicacion /></AuthProvider>); }
async function completarLogin() {
  const usuario = userEvent.setup();
  await usuario.type(await screen.findByLabelText("Correo electrónico"), EMAIL);
  await usuario.type(screen.getByLabelText("Contraseña"), "ClaveQA123!");
  await usuario.click(screen.getByRole("button", { name: "Ingresar" }));
  await usuario.type(await screen.findByLabelText("Código de verificación"), "123456");
  await usuario.click(screen.getByRole("button", { name: "Verificar código" }));
}
async function esperarDetalle() { return within(await screen.findByRole("region", { name: "Invitación de cuidado compartido" })); }
function detalle() { return within(screen.getByRole("region", { name: "Invitación de cuidado compartido" })); }
const respuestas = (peticion: ReturnType<typeof servidor>["peticion"]) => peticion.mock.calls.filter(([url, opciones]) => opciones?.method === "POST" && /\/(aceptar|rechazar)$/.test(String(url)));

it("ENL01: correo sin sesión conserva UUID durante login, 2FA y recarga sin aceptar", async () => {
  const { peticion } = servidor(); let vista = montar(false);
  await waitFor(() => expect(window.location.pathname).toBe("/login"));
  expect(new URLSearchParams(window.location.search).get("returnTo")).toBe(DESTINO);
  expect(peticion.mock.calls.some(([url]) => String(url).includes(`/invitaciones/${ID}`))).toBe(false);
  const usuario = userEvent.setup();
  await usuario.type(screen.getByLabelText("Correo electrónico"), EMAIL);
  await usuario.type(screen.getByLabelText("Contraseña"), "ClaveQA123!");
  await usuario.click(screen.getByRole("button", { name: "Ingresar" }));
  await screen.findByLabelText("Código de verificación");
  vista.unmount(); vista = montar(false);
  await usuario.type(await screen.findByLabelText("Código de verificación"), "123456");
  await usuario.click(screen.getByRole("button", { name: "Verificar código" }));
  await (await esperarDetalle()).findByText("Ana QA");
  expect(window.location.pathname + window.location.search).toBe(DESTINO);
  expect(respuestas(peticion)).toHaveLength(0);
  expect(screen.getByLabelText("Mascotas visibles").textContent).toBe("");
  const login = peticion.mock.calls.find(([url]) => String(url).endsWith("/auth/login"))!;
  expect(JSON.parse(String(login[1]?.body))).toEqual({ email: EMAIL, password: "ClaveQA123!" });
  vista.unmount();
});
it.each(["aceptar", "rechazar"] as const)("ENL02: %s explícitamente actualiza detalle, bandeja y mascotas", async (accion) => {
  const { peticion } = servidor(); montar(); await screen.findByRole("button", { name: "Aceptar invitación" });
  await waitFor(() => expect(peticion.mock.calls.some(([url]) => String(url).endsWith("/mascotas"))).toBe(true));
  const previas = peticion.mock.calls.filter(([url]) => String(url).endsWith("/mascotas")).length;
  const usuario = userEvent.setup(); const nombre = accion === "aceptar" ? "Aceptar invitación" : "Rechazar invitación";
  expect(respuestas(peticion)).toHaveLength(0);
  await usuario.click(detalle().getByRole("button", { name: nombre }));
  await usuario.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: nombre }));
  await screen.findByText(accion === "aceptar" ? "Invitación aceptada" : "Invitación rechazada");
  await (await esperarDetalle()).findByText(accion === "aceptar" ? "Estado: Aceptada" : "Estado: Rechazada");
  await waitFor(() => expect(peticion.mock.calls.filter(([url]) => String(url).endsWith("/mascotas")).length).toBeGreaterThan(previas));
  expect(respuestas(peticion)).toHaveLength(1);
  expect(String(respuestas(peticion)[0]![0])).toBe(`https://api.enlaces.test/cuidado-compartido/invitaciones/${ID}/${accion}`);
  await waitFor(() => expect(screen.getByLabelText("Mascotas visibles").textContent).toBe(accion === "aceptar" ? "Luna de Ana" : ""));
});
it("ENL03: otra cuenta recibe 403 y puede cerrar sesión e ingresar con la destinataria", async () => {
  const { peticion } = servidor({ email: "otra@example.test" }); montar();
  await screen.findByText("Esta invitación es para otra cuenta.");
  expect(detalle().queryByRole("button", { name: "Aceptar invitación" })).toBeNull();
  await userEvent.setup().click(screen.getByRole("button", { name: "Ingresar con otra cuenta" }));
  await waitFor(() => expect(window.location.pathname).toBe("/login"));
  expect(new URLSearchParams(window.location.search).get("returnTo")).toBe(DESTINO);
  await completarLogin(); await (await esperarDetalle()).findByText("Ana QA");
  expect(respuestas(peticion)).toHaveLength(0);
  expect(window.location.pathname + window.location.search).toBe(DESTINO);
});
it.each(["EXPIRADA", "CANCELADA", "RECHAZADA", "ACEPTADA"])("ENL04: GET 200 con %s informa el estado sin responder ni habilitar mascotas", async (estado) => {
  const { peticion } = servidor({ estado }); montar(); await (await esperarDetalle()).findByText("Ana QA");
  expect(detalle().queryByRole("button", { name: "Aceptar invitación" })).toBeNull();
  expect(respuestas(peticion)).toHaveLength(0);
  expect(screen.getByLabelText("Mascotas visibles").textContent).toBe("");
  if (estado === "ACEPTADA") await (await esperarDetalle()).findByText("Esta invitación fue aceptada, pero actualmente no tenés acceso compartido.");
});
it("ENL05: 404 se distingue de 403 y no ofrece responder", async () => {
  servidor({ getStatus: 404 }); montar(); await screen.findByText("No encontramos esta invitación.");
  expect(screen.queryByText("Esta invitación es para otra cuenta.")).toBeNull();
  expect(detalle().queryByRole("button", { name: "Aceptar invitación" })).toBeNull();
});
it.each([[410, "INVITACION_EXPIRADA", "Estado: Expirada"], [409, "INVITACION_NO_PENDIENTE", "Estado: Cancelada"]] as const)("ENL06: responder recibe %s, refresca el detalle sin éxito falso", async (postStatus, codigo, estadoFinal) => {
  const { peticion } = servidor({ postStatus, codigo }); montar(); await (await esperarDetalle()).findByText("Ana QA");
  const usuario = userEvent.setup(); await usuario.click(detalle().getByRole("button", { name: "Aceptar invitación" }));
  await usuario.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Aceptar invitación" }));
  await (await esperarDetalle()).findByText(estadoFinal);
  expect(screen.queryByText("Invitación aceptada")).toBeNull();
  expect(screen.getByLabelText("Mascotas visibles").textContent).toBe("");
  expect(respuestas(peticion)).toHaveLength(1);
});
it("ENL07: sesión vencida al responder conserva el destino y no reenvía el POST después del re-login", async () => {
  const control = servidor(); montar(); await (await esperarDetalle()).findByText("Ana QA");
  const usuario = userEvent.setup(); await usuario.click(detalle().getByRole("button", { name: "Aceptar invitación" }));
  control.vencerSesion();
  await usuario.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Aceptar invitación" }));
  await waitFor(() => expect(window.location.pathname).toBe("/login"));
  expect(readSession()).toBeNull();
  expect(new URLSearchParams(window.location.search).get("returnTo")).toBe(DESTINO);
  await completarLogin(); await (await esperarDetalle()).findByText("Ana QA");
  expect(respuestas(control.peticion)).toHaveLength(1);
  expect(screen.getByLabelText("Mascotas visibles").textContent).toBe("");
});
it("ENL08: doble clic mientras acepta produce un único POST y bloquea cerrar", async () => {
  const pendiente = diferida<Response>(); const control = servidor({ pendiente: pendiente.promesa }); montar();
  await (await esperarDetalle()).findByText("Ana QA"); const usuario = userEvent.setup();
  await usuario.click(detalle().getByRole("button", { name: "Aceptar invitación" }));
  await usuario.dblClick(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Aceptar invitación" }));
  expect(respuestas(control.peticion)).toHaveLength(1);
  expect((within(screen.getByRole("alertdialog")).getByRole("button", { name: "Volver" }) as HTMLButtonElement).disabled).toBe(true);
  await act(async () => pendiente.resolver(Response.json({ codigo: "ERROR_INTERNO", mensaje: "No se confirmó", timestamp: "2026-12-05T18:00:00Z" }, { status: 500 })));
  await screen.findByText("No se confirmó");
  expect(screen.queryByText("Invitación aceptada")).toBeNull();
});
it("ENL09: enlace inválido no consulta una invitación ni modifica permisos", async () => {
  window.history.replaceState(null, "", "/cuidado-compartido?invitacionId=invalido");
  const { peticion } = servidor(); montar(); await screen.findByText("El enlace de invitación no es válido.");
  expect(peticion.mock.calls.some(([url]) => String(url).includes("/invitaciones/"))).toBe(false);
  expect(respuestas(peticion)).toHaveLength(0);
});

it("ENL10: aceptación histórica devuelve acceso inactivo y no lo recupera al recargar", async () => {
  const { peticion } = servidor({ historica: true }); const vista = montar();
  await (await esperarDetalle()).findByText("Ana QA"); const usuario = userEvent.setup();
  await usuario.click(detalle().getByRole("button", { name: "Aceptar invitación" }));
  await usuario.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Aceptar invitación" }));
  await (await esperarDetalle()).findByText("Esta invitación fue aceptada, pero actualmente no tenés acceso compartido.");
  expect(screen.getByLabelText("Mascotas visibles").textContent).toBe("");
  vista.unmount(); montar();
  await (await esperarDetalle()).findByText("Esta invitación fue aceptada, pero actualmente no tenés acceso compartido.");
  expect(screen.getByLabelText("Mascotas visibles").textContent).toBe(""); expect(respuestas(peticion)).toHaveLength(1);
});
it("ENL11: propietario puede consultar el detalle, pero no responder como destinatario", async () => {
  const { peticion } = servidor({ propietario: true, email: "propietaria@example.test" }); montar();
  await (await esperarDetalle()).findByText("Vos enviaste esta invitación. Solo la cuenta destinataria puede responderla.");
  expect(detalle().queryByRole("button", { name: "Aceptar invitación" })).toBeNull(); expect(respuestas(peticion)).toHaveLength(0);
});
it.each(["/login?returnTo=https%3A%2F%2Fajeno.test", "/login?returnTo=%2Fcuidadores&returnTo=%2Fcuidado-compartido"])("ENL12: login ignora retorno externo o ambiguo %s", async (ruta) => {
  window.history.replaceState(null, "", ruta); const { peticion } = servidor(); montar();
  await waitFor(() => expect(window.location.pathname).toBe("/inicio"));
  expect(peticion.mock.calls.some(([url]) => String(url).includes("/invitaciones/"))).toBe(false);
});
