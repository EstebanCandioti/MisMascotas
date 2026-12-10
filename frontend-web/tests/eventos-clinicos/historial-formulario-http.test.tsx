import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClinicalHistory } from "@/features/clinical-events/clinical-history";
import { useClinicalEvents } from "@/features/clinical-events/use-clinical-events";
import { usePets } from "@/features/pets/use-pets";
import type { ClinicalEventRequest, ClinicalEventResponse } from "@/features/clinical-events/types";
import { configureApiAuth } from "@/lib/api/api-client";
import { ID_AJENO, ID_MASCOTA, ID_OTRA, ID_PROPIETARIO, mascota } from "../mascotas/datos";

const cuenta = vi.hoisted(() => ({ perfil: "propietario" as "propietario" | "Familia" | "Cuidador" }));
vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.clinica.test" }));
vi.mock("@/features/auth/auth-context", () => ({ useAuth: () => ({ user: { idUsuario: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", esPremium: false } }) }));
vi.mock("@/features/cuidado-compartido/cuidado-compartido-context", () => ({ useCuidadoCompartido: () => ({
  estado: "listo", consultado: true, error: null,
  vinculos: cuenta.perfil === "propietario" ? [] : [{ propietarioId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", invitadoId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", perfil: cuenta.perfil, activo: true }],
}) }));
const sesion = { accessToken: "acceso-clinico-ficticio", refreshToken: "refresh-ficticio", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" };
let desconectar: () => void;
const renovar = vi.fn(async () => sesion);
beforeEach(() => {
  cuenta.perfil = "propietario";
  desconectar = configureApiAuth({ getSession: () => sesion, refreshSession: renovar, onSessionExpired: vi.fn() });
});
afterEach(() => desconectar());

const ejemplos = [
  { tipo: "PESO", etiqueta: "Control de peso", hora: "23:30", horaVisible: /23:30|11:30 p\.\s*m\./, instant: "2026-12-01T02:30:00.000Z", campos: { valorPeso: 8.5 }, resumen: "8.5 kg" },
  { tipo: "VACUNA", etiqueta: "Vacuna", hora: "00:15", horaVisible: /00:15|12:15 a\.\s*m\./, instant: "2026-11-30T03:15:00.000Z", campos: { nombre: "Antirrábica QA", observaciones: "Lote ficticio QA" }, resumen: "Antirrábica QA" },
  { tipo: "CONSULTA_VETERINARIA", etiqueta: "Consulta veterinaria", hora: "12:00", horaVisible: /12:00/, instant: "2026-11-30T15:00:00.000Z", campos: { motivo: "Control general QA", diagnostico: "Sin novedades QA", observaciones: "Seguimiento QA" }, resumen: "Control general QA" },
] as const;
function evento(cambios: Partial<ClinicalEventResponse> = {}): ClinicalEventResponse {
  return { idEvento: "90000000-0000-4000-8000-000000000001", mascotaId: ID_MASCOTA, registradoPorId: ID_PROPIETARIO,
    registradoPorNombre: "Actor QA", tipo: "VACUNA", fecha: "2026-11-29T15:00:00Z", nombre: "Vacuna previa", dosis: null,
    valorPeso: null, motivo: null, diagnostico: null, observaciones: null, creadoEn: "2026-12-01T15:00:00Z", ...cambios };
}
/** Almacén de respuestas controladas. No sustituye las validaciones del servidor real. */
function servidor(iniciales: ClinicalEventResponse[] = [], rechazo?: number) {
  let eventos = [...iniciales]; let siguiente = 10; let rechazar = Boolean(rechazo);
  const mascotas = [mascota({ propietarioId: cuenta.perfil === "propietario" ? ID_PROPIETARIO : ID_AJENO }), mascota({ idMascota: ID_OTRA, nombre: "Otra mascota" })];
  const peticion = vi.fn<typeof fetch>(async (entrada, opciones) => {
    expect(new Headers(opciones?.headers).get("Authorization")).toBe("Bearer acceso-clinico-ficticio");
    const url = new URL(String(entrada)); const metodo = opciones?.method ?? "GET";
    if (metodo === "GET" && url.pathname === "/mascotas") return Response.json(mascotas);
    if (metodo === "GET" && mascotas.some((pet) => url.pathname === `/mascotas/${pet.idMascota}`)) return Response.json(mascotas.find((pet) => url.pathname.endsWith(pet.idMascota)));
    const porMascota = /^\/mascotas\/([^/]+)\/eventos-clinicos$/.exec(url.pathname);
    if (metodo === "GET" && porMascota) return Response.json(eventos.filter((e) => e.mascotaId === porMascota[1] && (!url.searchParams.has("tipo") || e.tipo === url.searchParams.get("tipo"))));
    if (metodo === "POST" && porMascota) {
      if (rechazar) {
        rechazar = false;
        return Response.json({ codigo: rechazo === 403 ? "ACCESO_DENEGADO" : rechazo === 400 ? "ERROR_VALIDACION" : "ERROR_INTERNO", mensaje: "No se pudo registrar el evento QA", timestamp: "2026-12-05T18:00:00Z" }, { status: rechazo ?? 500 });
      }
      const pedido = JSON.parse(String(opciones?.body)) as ClinicalEventRequest;
      const creado = evento({ nombre: null, ...pedido, mascotaId: porMascota[1], idEvento: `90000000-0000-4000-8000-${String(siguiente++).padStart(12, "0")}` });
      eventos = [...eventos, creado]; return Response.json(creado, { status: 201 });
    }
    const actual = eventos.find((e) => url.pathname === `/eventos-clinicos/${e.idEvento}`);
    if (actual && metodo === "GET") return Response.json(actual);
    if (actual && metodo === "PUT") {
      const actualizado = { ...actual, ...JSON.parse(String(opciones?.body)) };
      eventos = eventos.map((e) => e.idEvento === actual.idEvento ? actualizado : e); return Response.json(actualizado);
    }
    if (actual && metodo === "DELETE") {
      expect(opciones?.body).toBeUndefined(); eventos = eventos.filter((e) => e.idEvento !== actual.idEvento);
      return new Response(null, { status: 204 });
    }
    throw new Error(`Petición no prevista: ${metodo} ${url.pathname}`);
  });
  vi.stubGlobal("fetch", peticion); return peticion;
}
function Aplicacion() {
  const mascotas = usePets(true);
  const clinicos = useClinicalEvents(true, mascotas);
  const pet = mascotas.pets.find((p) => p.idMascota === ID_MASCOTA);
  return pet ? <ClinicalHistory pet={pet} petId={pet.idMascota} petName={pet.nombre} controller={clinicos} /> : <p>Cargando mascota</p>;
}
const cambiar = (nombre: string, valor: string) => fireEvent.change(screen.getByLabelText(nombre), { target: { value: valor } });
async function completar(usuario: ReturnType<typeof userEvent.setup>, ejemplo: typeof ejemplos[number]) {
  await usuario.click((await screen.findAllByRole("button", { name: "Registrar evento" }))[0]!);
  await usuario.selectOptions(screen.getByLabelText("Tipo"), ejemplo.tipo);
  cambiar("Fecha", "2026-11-30"); cambiar("Hora", ejemplo.hora);
  if (ejemplo.tipo === "PESO") await usuario.type(screen.getByLabelText("Peso (kg)"), "8.5");
  if (ejemplo.tipo === "VACUNA") await usuario.type(screen.getByLabelText("Nombre de la vacuna"), ejemplo.campos.nombre);
  if (ejemplo.tipo === "CONSULTA_VETERINARIA") {
    await usuario.type(screen.getByLabelText("Motivo"), ejemplo.campos.motivo);
    await usuario.type(screen.getByLabelText("Diagnóstico"), ejemplo.campos.diagnostico);
  }
  if (ejemplo.tipo !== "PESO") await usuario.type(screen.getByLabelText("Observaciones"), ejemplo.campos.observaciones);
}
const escrituras = (peticion: ReturnType<typeof servidor>, metodo: string) => peticion.mock.calls.filter(([, opciones]) => opciones?.method === metodo);

// Se prueban las acciones de UI; no se llama a onSave ni a los métodos del hook directamente.
describe.each(["propietario", "Familia"] as const)("QA-CLI-01 %s", (perfil) => {
  it.each(ejemplos)("U01 $tipo: alta, filtro y detalle conservan fecha argentina y datos", async (ejemplo) => {
    cuenta.perfil = perfil;
    const peticion = servidor([evento({ mascotaId: ID_OTRA, nombre: "Evento de otra mascota" })]);
    const usuario = userEvent.setup(); const vista = render(<Aplicacion />);
    await screen.findByText("Sin eventos clínicos");
    await completar(usuario, ejemplo); await usuario.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Registrar evento" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByText(ejemplo.resumen)).toBeDefined();
    expect(screen.queryByText("Evento de otra mascota")).toBeNull();
    const altas = escrituras(peticion, "POST"); expect(altas).toHaveLength(1);
    expect(altas[0]![0]).toBe(`https://api.clinica.test/mascotas/${ID_MASCOTA}/eventos-clinicos`);
    expect(JSON.parse(String(altas[0]![1]?.body))).toEqual({ mascotaId: ID_MASCOTA, tipo: ejemplo.tipo, fecha: ejemplo.instant, ...ejemplo.campos });
    const tiempo = document.querySelector("time")!;
    expect(tiempo.getAttribute("dateTime")).toBe(ejemplo.instant);
    expect(tiempo.textContent).toContain("30 nov 2026"); expect(tiempo.textContent).toMatch(ejemplo.horaVisible);
    await usuario.click(screen.getByRole("button", { name: ejemplo.etiqueta }));
    expect(await screen.findByText(ejemplo.resumen)).toBeDefined();
    expect(peticion.mock.calls.some(([ruta]) => ruta === `https://api.clinica.test/mascotas/${ID_MASCOTA}/eventos-clinicos?tipo=${ejemplo.tipo}`)).toBe(true);
    await usuario.click(screen.getByRole("button", { name: "Ver detalle y gestionar" }));
    const dialogo = await screen.findByRole("dialog");
    expect(await within(dialogo).findByText("Luna")).toBeDefined();
    expect(within(dialogo).getAllByText(ejemplo.resumen).length).toBeGreaterThan(0);
    if (ejemplo.tipo !== "PESO") expect(within(dialogo).getByText(ejemplo.campos.observaciones)).toBeDefined();
    if (ejemplo.tipo === "CONSULTA_VETERINARIA") expect(within(dialogo).getByText(ejemplo.campos.diagnostico)).toBeDefined();
    expect(peticion.mock.calls.some(([ruta]) => String(ruta).startsWith("https://api.clinica.test/eventos-clinicos/"))).toBe(true);
    await usuario.click(within(dialogo).getByRole("button", { name: "Editar" }));
    expect((screen.getByLabelText("Fecha") as HTMLInputElement).value).toBe("2026-11-30");
    expect((screen.getByLabelText("Hora") as HTMLInputElement).value).toBe(ejemplo.hora);
    await usuario.click(screen.getByRole("button", { name: "Cancelar" }));
    vista.unmount(); render(<Aplicacion />);
    expect(await screen.findByText(ejemplo.resumen)).toBeDefined();
    expect(document.querySelector("time")?.textContent).toContain("30 nov 2026");
  });

  it("U04: editar con PUT 200 y eliminar con DELETE 204 se conserva al recargar", async () => {
    cuenta.perfil = perfil; const peticion = servidor([evento()]); const usuario = userEvent.setup();
    const vista = render(<Aplicacion />);
    await usuario.click(await screen.findByRole("button", { name: "Ver detalle y gestionar" }));
    await usuario.click(await screen.findByRole("button", { name: "Editar" }));
    await usuario.clear(screen.getByLabelText("Nombre de la vacuna"));
    await usuario.type(screen.getByLabelText("Nombre de la vacuna"), "Vacuna actualizada QA");
    await usuario.click(screen.getByRole("button", { name: "Guardar cambios" }));
    const dialogo = screen.getByRole("dialog");
    expect((await within(dialogo).findAllByText("Vacuna actualizada QA")).length).toBeGreaterThan(0);
    const cambios = escrituras(peticion, "PUT"); expect(cambios).toHaveLength(1);
    expect(cambios[0]![0]).toBe("https://api.clinica.test/eventos-clinicos/90000000-0000-4000-8000-000000000001");
    expect(JSON.parse(String(cambios[0]![1]?.body))).toEqual({ mascotaId: ID_MASCOTA, tipo: "VACUNA", fecha: "2026-11-29T15:00:00.000Z", nombre: "Vacuna actualizada QA" });
    await usuario.click(within(dialogo).getByRole("button", { name: "Eliminar" }));
    await usuario.click(within(dialogo).getByRole("button", { name: "Confirmar eliminación" }));
    await screen.findByText("Sin eventos clínicos"); expect(escrituras(peticion, "DELETE")).toHaveLength(1);
    vista.unmount(); render(<Aplicacion />); await screen.findByText("Sin eventos clínicos");
    expect(screen.queryByText("Vacuna actualizada QA")).toBeNull();
  });
});

it("QA-CLI-01 U02: Cuidador consulta tipos y detalles sin acciones de escritura", async () => {
  cuenta.perfil = "Cuidador";
  const eventos = ejemplos.map((e, i) => evento({ nombre: null, ...e.campos, tipo: e.tipo, fecha: e.instant, idEvento: `90000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}` }));
  const peticion = servidor(eventos); const usuario = userEvent.setup(); render(<Aplicacion />);
  await screen.findByText("Antirrábica QA");
  expect(screen.queryByRole("button", { name: "Registrar evento" })).toBeNull();
  for (const ejemplo of ejemplos) {
    await usuario.click(screen.getByRole("button", { name: ejemplo.etiqueta }));
    await screen.findByText(ejemplo.resumen);
    expect(screen.getAllByRole("button", { name: "Ver detalle" })).toHaveLength(1);
    await usuario.click(screen.getByRole("button", { name: "Ver detalle" }));
    const dialogo = screen.getByRole("dialog"); await within(dialogo).findByText("Luna");
    expect(within(dialogo).queryByRole("button", { name: "Editar" })).toBeNull();
    expect(within(dialogo).queryByRole("button", { name: "Eliminar" })).toBeNull();
    await usuario.click(within(dialogo).getByRole("button", { name: "Cerrar" }));
  }
  expect(escrituras(peticion, "POST")).toHaveLength(0);
  expect(escrituras(peticion, "PUT")).toHaveLength(0); expect(escrituras(peticion, "DELETE")).toHaveLength(0);
});

it.each([400, 403, 500])("QA-CLI-01 U03: POST %s conserva borrador y lista, permite reintentar sin refresh", async (estado) => {
  const peticion = servidor([evento()], estado); const usuario = userEvent.setup(); render(<Aplicacion />);
  await screen.findByText("Vacuna previa"); await completar(usuario, ejemplos[1]);
  await usuario.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Registrar evento" }));
  expect((await screen.findByRole("alert")).textContent).toBe("No se pudo registrar el evento QA");
  expect(screen.getByText("Vacuna previa")).toBeDefined();
  expect((screen.getByLabelText("Nombre de la vacuna") as HTMLInputElement).value).toBe("Antirrábica QA");
  expect((screen.getByLabelText("Observaciones") as HTMLTextAreaElement).value).toBe("Lote ficticio QA");
  expect((screen.getByLabelText("Fecha") as HTMLInputElement).value).toBe("2026-11-30");
  expect((screen.getByLabelText("Hora") as HTMLInputElement).value).toBe("00:15");
  expect(screen.queryByText("Antirrábica QA")).toBeNull();
  expect(escrituras(peticion, "POST")).toHaveLength(1); expect(renovar).not.toHaveBeenCalled();
  await usuario.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Registrar evento" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(await screen.findByText("Antirrábica QA")).toBeDefined();
  expect(escrituras(peticion, "POST")).toHaveLength(2);
});
