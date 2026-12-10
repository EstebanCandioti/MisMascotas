import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EstadoPermisos } from "@/features/permissions/estado-permisos";
import { SharedView } from "@/components/screens/shared-view";
import { CuidadoCompartidoProvider, useCuidadoCompartido } from "@/features/cuidado-compartido/cuidado-compartido-context";
import type { Bandeja, InvitacionDetalle, PerfilCompartido } from "@/features/cuidado-compartido/tipos";
import { configureApiAuth } from "@/lib/api/api-client";
import { bandeja, USUARIO, vinculo } from "../permisos/datos";
import { diferida } from "../mascotas/datos";

vi.mock("@/features/auth/auth-context", () => ({ useAuth: () => ({ user: { idUsuario: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", esPremium: false } }) }));
vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.cuidado.test" }));
const sesion = { accessToken: "acceso-ficticio", refreshToken: "refresh-ficticio", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" };
let desconectar: () => void;
beforeEach(() => {
  desconectar = configureApiAuth({ getSession: () => sesion, refreshSession: vi.fn(async () => sesion), onSessionExpired: vi.fn() });
  // jsdom no implementa showModal: solo se sustituye la apertura nativa, no el contenido.
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: function (this: HTMLDialogElement) { this.setAttribute("open", ""); } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: function (this: HTMLDialogElement) { this.removeAttribute("open"); } });
});
afterEach(() => desconectar());
function invitacion(cambios: Partial<InvitacionDetalle> = {}): InvitacionDetalle {
  return { idInvitacion: "10000000-0000-4000-8000-000000000001", propietarioId: USUARIO, nombrePropietario: "Dueña QA",
    emailInvitado: "persona@example.test", perfil: "Familia", estado: "PENDIENTE", creadoEn: "2026-12-05T18:00:00Z", expiraEn: "2026-12-07T18:00:00Z", ...cambios };
}
const errorHttp = (status: number, codigo: string, mensaje: string) => Response.json({ codigo, mensaje, timestamp: "2026-12-05T18:00:00Z" }, { status });
function servidor(inicial = bandeja(), escribir?: (ruta: string, opciones: RequestInit) => Promise<Response> | Response) {
  let datos = structuredClone(inicial);
  let lectura: (() => Promise<Response> | Response) | undefined;
  const peticion = vi.fn<typeof fetch>(async (url, opciones = {}) => {
    expect(new Headers(opciones.headers).get("Authorization")).toBe("Bearer acceso-ficticio");
    const ruta = new URL(String(url)).pathname;
    if ((opciones.method ?? "GET") === "GET") {
      expect(ruta).toBe("/cuidado-compartido/me");
      expect(opciones.body).toBeUndefined();
      return lectura ? lectura() : Response.json(datos);
    }
    if (escribir) return escribir(ruta, opciones);
    expect(ruta).toBe("/cuidado-compartido/invitaciones");
    expect(opciones.method).toBe("POST");
    const solicitud = JSON.parse(String(opciones.body)) as { emailInvitado: string; perfil: PerfilCompartido };
    const nueva = invitacion(solicitud);
    datos = { ...datos, invitacionesEnviadas: [nueva], cupo: { ...datos.cupo, ocupados: 1, invitacionesPendientes: 1, disponibles: datos.cupo.limite === null ? null : 2 } };
    return Response.json(nueva, { status: 201 });
  });
  vi.stubGlobal("fetch", peticion);
  return { peticion, cambiar: (nueva: Bandeja) => { datos = nueva; }, leerCon: (operacion: () => Promise<Response> | Response) => { lectura = operacion; } };
}
function Permisos() { const contexto = useCuidadoCompartido(); return <output aria-label="Vínculos vigentes">{contexto.vinculos.map((v) => v.propietarioId + ":" + v.perfil).join(",")}</output>; }
function AlertaGlobal() { const cuidado = useCuidadoCompartido(); return <EstadoPermisos silencioso={cuidado.actualizacionSilenciosa} />; }
function mostrar(usuario = USUARIO, conAvisos = false) {
  return render(<CuidadoCompartidoProvider usuarioId={usuario} ruta="/cuidadores">{conAvisos && <AlertaGlobal />}<SharedView /><Permisos /></CuidadoCompartidoProvider>);
}
async function abrir() {
  await screen.findByText("0 de 3 lugares ocupados");
  const usuario = userEvent.setup();
  await usuario.click(screen.getByRole("button", { name: "Invitar a alguien" }));
  return { usuario, dialogo: within(screen.getByRole("dialog")) };
}
const escrituras = (peticion: ReturnType<typeof servidor>["peticion"]) => peticion.mock.calls.filter(([, opciones]) => (opciones?.method ?? "GET") !== "GET");

it.each(["Familia", "Cuidador"] as const)("CUI01: formulario envía %s, muestra pendiente y actualiza el cupo", async (perfil) => {
  const { peticion } = servidor(); mostrar();
  const { usuario, dialogo } = await abrir();
  await usuario.type(dialogo.getByLabelText("Email"), "persona@example.test");
  await usuario.selectOptions(dialogo.getByLabelText("Perfil"), perfil);
  await usuario.click(dialogo.getByRole("button", { name: "Enviar invitación" }));
  await screen.findByText("Invitación enviada");
  expect(screen.queryByRole("dialog")).toBeNull();
  await screen.findByText("1 de 3 lugares ocupados");
  expect(screen.getByText("2 lugares disponibles")).toBeDefined();
  expect(screen.getByText("Pendiente")).toBeDefined();
  expect(screen.getByText("persona@example.test")).toBeDefined();
  const [llamada] = escrituras(peticion);
  expect(JSON.parse(String(llamada![1]?.body))).toEqual({ emailInvitado: "persona@example.test", perfil });
  expect(escrituras(peticion)).toHaveLength(1);
  expect(screen.getByLabelText("Vínculos vigentes").textContent).toBe("");
});
it("CUI02: Free sin lugares bloquea Invitar y muestra activos más pendientes", async () => {
  const datos = bandeja(); datos.cupo = { esPremium: false, limite: 3, accesosActivos: 2, invitacionesPendientes: 1, ocupados: 3, disponibles: 0 };
  const { peticion } = servidor(datos); mostrar();
  await screen.findByText("3 de 3 lugares ocupados");
  expect((screen.getByRole("button", { name: "Invitar a alguien" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText("2 accesos activos · 1 invitaciones pendientes vigentes")).toBeDefined();
  expect(escrituras(peticion)).toHaveLength(0);
});
it("CUI03: Premium respeta null como sin límite y permite invitar", async () => {
  const datos = bandeja(); datos.cupo = { ...datos.cupo, esPremium: true, limite: null, disponibles: null, ocupados: 8 };
  servidor(datos); mostrar(); await screen.findByText("Sin límite de lugares");
  expect(screen.queryByText("0 lugares disponibles")).toBeNull();
  expect((screen.getByRole("button", { name: "Invitar a alguien" }) as HTMLButtonElement).disabled).toBe(false);
});
it.each([
  [404, "RECURSO_NO_ENCONTRADO", "La cuenta destinataria no esta disponible"],
  [409, "LIMITE_INVITADOS_ALCANZADO", "Alcanzaste el límite de invitados"],
  [409, "INVITACION_YA_PENDIENTE", "Ya existe una invitacion pendiente para esta persona"],
  [500, "ERROR_INTERNO", "No pudimos guardar la invitación"],
] as const)("CUI04: rechazo %s/%s conserva email y perfil sin éxito ni fila nueva", async (status, codigo, mensaje) => {
  const { peticion } = servidor(bandeja(), () => errorHttp(status, codigo, mensaje)); mostrar();
  const { usuario, dialogo } = await abrir();
  await usuario.type(dialogo.getByLabelText("Email"), "inventado@example.test");
  await usuario.selectOptions(dialogo.getByLabelText("Perfil"), "Cuidador");
  await usuario.click(dialogo.getByRole("button", { name: "Enviar invitación" }));
  expect((await dialogo.findByRole("alert")).textContent).toBe(mensaje);
  expect((dialogo.getByLabelText("Email") as HTMLInputElement).value).toBe("inventado@example.test");
  expect((dialogo.getByLabelText("Perfil") as unknown as { value: string }).value).toBe("Cuidador");
  expect(screen.queryByText("Invitación enviada")).toBeNull();
  expect(screen.getByText("No enviaste invitaciones.")).toBeDefined();
  expect(screen.getByText("0 de 3 lugares ocupados")).toBeDefined();
  expect(escrituras(peticion)).toHaveLength(1);
});
it("CUI05: email vacío o mal formado no sale del formulario", async () => {
  const { peticion } = servidor(); mostrar(); const { usuario, dialogo } = await abrir();
  await usuario.click(dialogo.getByRole("button", { name: "Enviar invitación" }));
  await usuario.type(dialogo.getByLabelText("Email"), "inventado");
  await usuario.click(dialogo.getByRole("button", { name: "Enviar invitación" }));
  expect(escrituras(peticion)).toHaveLength(0);
  expect((dialogo.getByLabelText("Email") as HTMLInputElement).validity.valid).toBe(false);
});
it("CUI06: envío lento bloquea doble clic, cancelación y Escape", async () => {
  const pendiente = diferida<Response>(); const { peticion } = servidor(bandeja(), () => pendiente.promesa); mostrar();
  const { usuario, dialogo } = await abrir(); await usuario.type(dialogo.getByLabelText("Email"), "persona@example.test");
  await usuario.dblClick(dialogo.getByRole("button", { name: "Enviar invitación" }));
  expect(escrituras(peticion)).toHaveLength(1);
  expect((dialogo.getByRole("button", { name: "Cancelar" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
  expect(screen.getByRole("dialog")).toBeDefined();
  await act(async () => pendiente.resolver(Response.json(invitacion(), { status: 201 })));
  expect(await screen.findByText("Invitación enviada")).toBeDefined();
});
it("CUI07: POST exitoso y GET fallido muestra un solo éxito y bloquea otro envío hasta actualizar", async () => {
  const control = servidor(); mostrar(USUARIO, true); const { usuario, dialogo } = await abrir();
  control.leerCon(() => errorHttp(500, "ERROR_INTERNO", "Fallo de lectura"));
  await usuario.type(dialogo.getByLabelText("Email"), "persona@example.test");
  await usuario.click(dialogo.getByRole("button", { name: "Enviar invitación" }));
  await screen.findByText("Invitación enviada");
  await waitFor(() => expect((screen.getByRole("button", { name: "Actualizar" }) as HTMLButtonElement).disabled).toBe(false));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("persona@example.test")).toBeDefined();
  expect((screen.getByRole("button", { name: "Invitar a alguien" }) as HTMLButtonElement).disabled).toBe(true);
  expect(escrituras(control.peticion)).toHaveLength(1);
  control.leerCon(() => Response.json({ ...bandeja(), cupo: { ...bandeja().cupo, ocupados: 1, disponibles: 2 } }));
  await usuario.click(screen.getByRole("button", { name: "Actualizar" }));
  await screen.findByText("1 de 3 lugares ocupados");
  expect((screen.getByRole("button", { name: "Invitar a alguien" }) as HTMLButtonElement).disabled).toBe(false);
});
it("CUI08: recarga de pantalla conserva invitaciones y accesos sin conceder pendientes", async () => {
  const datos = bandeja(); datos.invitacionesRecibidas = [invitacion({ propietarioId: "otro", nombrePropietario: "Otro dueño" })];
  datos.accesosOtorgados = [vinculo({ propietarioId: USUARIO, invitadoId: "tercero" })];
  servidor(datos); const vista = mostrar(); await screen.findByText("Otro dueño");
  expect(screen.getByLabelText("Vínculos vigentes").textContent).toBe("");
  vista.unmount(); mostrar(); await screen.findByText("Otro dueño");
  expect(screen.getByText("Invitado QA")).toBeDefined(); expect(screen.getByLabelText("Vínculos vigentes").textContent).toBe("");
});
it("CUI09: aceptar concede el perfil y salir lo retira incluso si falla el GET posterior", async () => {
  const datos = bandeja(); const recibida = invitacion({ propietarioId: "otro", nombrePropietario: "Dueño QA" });
  datos.invitacionesRecibidas = [recibida];
  const acceso = vinculo(); let lecturasFallan = false;
  const control = servidor(datos, (ruta, opciones) => {
    expect(opciones.body).toBeUndefined();
    expect(opciones.method).toBe("POST");
    if (ruta.endsWith("/aceptar")) {
      control.cambiar({ ...datos, invitacionesRecibidas: [{ ...recibida, estado: "ACEPTADA" }], cuidadosRecibidos: [acceso] });
      return Response.json({ invitacion: { ...recibida, estado: "ACEPTADA" }, acceso });
    }
    expect(ruta).toBe("/cuidado-compartido/accesos/vinculo/salir");
    lecturasFallan = true;
    return Response.json({ ...acceso, activo: false });
  });
  control.leerCon(() => lecturasFallan ? errorHttp(500, "ERROR_INTERNO", "Sin lectura") : Response.json({ ...datos, invitacionesRecibidas: [{ ...recibida, estado: "ACEPTADA" }], cuidadosRecibidos: [acceso] }));
  // La primera consulta todavía debe representar la invitación pendiente.
  control.leerCon(() => Response.json(datos)); mostrar(); await screen.findByText("Pendiente");
  const usuario = userEvent.setup(); await usuario.click(screen.getByRole("button", { name: "Aceptar" }));
  control.leerCon(() => lecturasFallan ? errorHttp(500, "ERROR_INTERNO", "Sin lectura") : Response.json({ ...datos, invitacionesRecibidas: [{ ...recibida, estado: "ACEPTADA" }], cuidadosRecibidos: [acceso] }));
  await usuario.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Aceptar invitación" }));
  await screen.findByText("Invitación aceptada");
  await waitFor(() => expect(screen.getByLabelText("Vínculos vigentes").textContent).toBe("otro:Familia"));
  await waitFor(() => expect((screen.getByRole("button", { name: "Dejar de participar" }) as HTMLButtonElement).disabled).toBe(false));
  await usuario.click(screen.getByRole("button", { name: "Dejar de participar" }));
  await usuario.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Dejar de participar" }));
  await screen.findByText("Dejaste de participar en este cuidado");
  expect(screen.getByLabelText("Vínculos vigentes").textContent).toBe("");
  expect(screen.queryByRole("button", { name: "Dejar de participar" })).toBeNull();
});
it.each(["rechazar", "cancelar", "quitar"] as const)("CUI10: confirmar %s usa endpoint sin body y actualiza el estado", async (accion) => {
  const datos = bandeja(); const invitada = invitacion();
  datos.invitacionesRecibidas = accion === "rechazar" ? [invitada] : [];
  datos.invitacionesEnviadas = accion === "cancelar" ? [invitada] : [];
  datos.accesosOtorgados = accion === "quitar" ? [vinculo()] : [];
  const nombre = { rechazar: "Rechazar", cancelar: "Cancelar invitación", quitar: "Quitar acceso" }[accion];
  const ruta = accion === "quitar" ? "/cuidado-compartido/accesos/vinculo" : `/cuidado-compartido/invitaciones/${invitada.idInvitacion}/${accion}`;
  const control = servidor(datos, (url, opciones) => {
    expect(url).toBe(ruta); expect(opciones.body).toBeUndefined(); expect(opciones.method).toBe(accion === "quitar" ? "DELETE" : "POST");
    const estado = accion === "rechazar" ? "RECHAZADA" : "CANCELADA";
    control.cambiar({ ...datos, accesosOtorgados: [], invitacionesRecibidas: accion === "rechazar" ? [{ ...invitada, estado }] : [], invitacionesEnviadas: accion === "cancelar" ? [{ ...invitada, estado }] : [] });
    return Response.json(accion === "quitar" ? { ...vinculo(), activo: false } : { ...invitada, estado });
  });
  mostrar(); const usuario = userEvent.setup(); await screen.findByText("0 de 3 lugares ocupados");
  await usuario.click(screen.getByRole("button", { name: nombre }));
  expect(escrituras(control.peticion)).toHaveLength(0);
  await usuario.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: accion === "rechazar" ? "Rechazar invitación" : nombre }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(escrituras(control.peticion)).toHaveLength(1);
  if (accion === "quitar") expect(screen.queryByText("Invitado QA")).toBeNull();
  else expect(screen.getByText(accion === "rechazar" ? "Rechazada" : "Cancelada")).toBeDefined();
});
it.each([403, 410, 500])("CUI11: administrar con error %s mantiene el diálogo y no concede permisos", async (status) => {
  const datos = bandeja(); datos.invitacionesRecibidas = [invitacion()];
  const control = servidor(datos, () => errorHttp(status, "RECHAZO_QA", "No se pudo completar"));
  mostrar(); await screen.findByText("Pendiente"); const usuario = userEvent.setup();
  await usuario.click(screen.getByRole("button", { name: "Aceptar" }));
  await usuario.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Aceptar invitación" }));
  expect((await screen.findByRole("alert")).textContent).toBe("No se pudo completar");
  expect(screen.getByLabelText("Vínculos vigentes").textContent).toBe("");
  expect(screen.queryByText("Invitación aceptada")).toBeNull();
  expect(escrituras(control.peticion)).toHaveLength(1);
});
it("CUI12: actualizar el cupo durante el formulario bloquea el envío y conserva el borrador", async () => {
  const control = servidor(); mostrar(); const { usuario, dialogo } = await abrir();
  const antigua = diferida<Response>();
  control.leerCon(() => antigua.promesa);
  act(() => window.dispatchEvent(new Event("focus")));
  await waitFor(() => expect(control.peticion).toHaveBeenCalledTimes(2));
  // Se conserva el borrador, pero no se permite enviar mientras el cupo se consulta.
  expect((dialogo.getByRole("button", { name: "Enviar invitación" }) as HTMLButtonElement).disabled).toBe(true);
  await act(async () => antigua.resolver(Response.json(bandeja())));
  await usuario.type(dialogo.getByLabelText("Email"), "persona@example.test");
  control.leerCon(() => Response.json({ ...bandeja(), invitacionesEnviadas: [invitacion()] }));
  await usuario.click(dialogo.getByRole("button", { name: "Enviar invitación" }));
  await screen.findByText("Invitación enviada"); expect(screen.getByText("persona@example.test")).toBeDefined();
});
it("CUI13: carga inicial fallida permite reintentar sin ejecutar escrituras", async () => {
  const control = servidor(); control.leerCon(() => errorHttp(500, "ERROR_INTERNO", "No se pudo leer")); mostrar();
  await screen.findByRole("alert"); control.leerCon(() => Response.json(bandeja()));
  await userEvent.setup().click(screen.getByRole("button", { name: "Actualizar" }));
  await screen.findByText("0 de 3 lugares ocupados"); expect(escrituras(control.peticion)).toHaveLength(0);
});

it("CUI14: lectura iniciada durante el POST no pisa su confirmación al llegar tarde", async () => {
  const envio = diferida<Response>(); const lectura = diferida<Response>();
  const control = servidor(bandeja(), () => envio.promesa); mostrar();
  const { usuario, dialogo } = await abrir();
  await usuario.type(dialogo.getByLabelText("Email"), "persona@example.test");
  await usuario.click(dialogo.getByRole("button", { name: "Enviar invitación" }));
  control.leerCon(() => lectura.promesa);
  act(() => window.dispatchEvent(new Event("focus")));
  await waitFor(() => expect(control.peticion.mock.calls.filter(([, opciones]) => (opciones?.method ?? "GET") === "GET")).toHaveLength(2));
  const actualizada = { ...bandeja(), invitacionesEnviadas: [invitacion()], cupo: { ...bandeja().cupo, ocupados: 1, disponibles: 2 } };
  control.leerCon(() => Response.json(actualizada));
  await act(async () => envio.resolver(Response.json(invitacion(), { status: 201 })));
  await screen.findByText("1 de 3 lugares ocupados");
  await act(async () => lectura.resolver(Response.json(bandeja())));
  expect(screen.getByText("persona@example.test")).toBeDefined();
  expect(screen.getByText("1 de 3 lugares ocupados")).toBeDefined();
});
it.each(["quitar", "salir"] as const)("CUI15: error al %s conserva el acceso confirmado y permite reintentar", async (accion) => {
  const datos = bandeja(accion === "salir" ? [vinculo()] : []);
  datos.accesosOtorgados = accion === "quitar" ? [vinculo()] : [];
  const control = servidor(datos, () => errorHttp(500, "ERROR_INTERNO", "La operación no se confirmó"));
  mostrar(); await screen.findByText("0 de 3 lugares ocupados"); const usuario = userEvent.setup();
  const nombre = accion === "quitar" ? "Quitar acceso" : "Dejar de participar";
  await usuario.click(screen.getByRole("button", { name: nombre }));
  await usuario.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: nombre }));
  await screen.findByText("La operación no se confirmó");
  expect(screen.getByLabelText("Vínculos vigentes").textContent).toBe(accion === "salir" ? "otro:Familia" : "");
  expect((within(screen.getByRole("alertdialog")).getByRole("button", { name: nombre }) as HTMLButtonElement).disabled).toBe(false);
  expect(escrituras(control.peticion)).toHaveLength(1);
  await usuario.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Volver" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByRole("button", { name: nombre })).toBeDefined();
});
it("CUI16: cancelar una confirmación no envía ninguna solicitud de cambio", async () => {
  const datos = bandeja([vinculo()]); const control = servidor(datos); mostrar();
  await screen.findByText("Dueño QA"); const usuario = userEvent.setup();
  await usuario.click(screen.getByRole("button", { name: "Dejar de participar" }));
  await usuario.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Volver" }));
  expect(escrituras(control.peticion)).toHaveLength(0);
  expect(screen.getByLabelText("Vínculos vigentes").textContent).toBe("otro:Familia");
});

it("CUI17: un envío de la cuenta anterior no aparece en la cuenta que inicia después", async () => {
  const pendiente = diferida<Response>(); const control = servidor(bandeja(), () => pendiente.promesa);
  const vista = mostrar(); const { usuario, dialogo } = await abrir();
  await usuario.type(dialogo.getByLabelText("Email"), "persona@example.test");
  await usuario.click(dialogo.getByRole("button", { name: "Enviar invitación" }));
  vista.rerender(<CuidadoCompartidoProvider usuarioId="otra-cuenta" ruta="/cuidadores"><SharedView /><Permisos /></CuidadoCompartidoProvider>);
  await screen.findByText("No enviaste invitaciones.");
  await act(async () => pendiente.resolver(Response.json(invitacion(), { status: 201 })));
  expect(screen.queryByText("persona@example.test")).toBeNull();
  expect(screen.queryByText("Invitación enviada")).toBeNull();
  expect(screen.getByText("No enviaste invitaciones.")).toBeDefined();
  expect(escrituras(control.peticion)).toHaveLength(1);
});
