import type { AnchorHTMLAttributes } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PetsView } from "@/components/screens/pets-view";
import { PetDetailView } from "@/components/screens/pet-detail-view";
import { usePets } from "@/features/pets/use-pets";
import type { Pet, PetRequest } from "@/features/pets/types";
import { configureApiAuth } from "@/lib/api/api-client";
import { controladorClinico, ID_AJENO, ID_MASCOTA, ID_OTRA, mascota } from "./datos";

const cuenta = vi.hoisted(() => ({ premium: false, perfil: "Familia" as "Familia" | "Cuidador" }));
const navegacion = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.mascotas.test" }));
vi.mock("@/features/auth/auth-context", () => ({ useAuth: () => ({ status: "authenticated", user: { idUsuario: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", esPremium: cuenta.premium } }) }));
vi.mock("@/features/cuidado-compartido/cuidado-compartido-context", () => ({ useCuidadoCompartido: () => ({
  estado: "listo", consultado: true, error: null,
  vinculos: [{ activo: true, propietarioId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", invitadoId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", perfil: cuenta.perfil }],
}) }));
// Se reemplaza únicamente la navegación de Next. Las pantallas y permisos son reales.
vi.mock("next/navigation", () => ({ useRouter: () => navegacion }));
vi.mock("next/link", () => ({ default: ({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} href={href} onClick={(evento) => { evento.preventDefault(); navegacion.push(href); }} /> }));
// El historial clínico tiene sus propias pruebas y no participa de la gestión del perfil.
vi.mock("@/features/clinical-events/clinical-history", () => ({ ClinicalHistory: () => null }));

const sesion = { accessToken: "acceso-ficticio", refreshToken: "refresh-ficticio", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" };
const renovar = vi.fn(async () => sesion);
let desconectar: () => void;
beforeEach(() => {
  cuenta.premium = false; cuenta.perfil = "Familia";
  navegacion.push.mockReset(); navegacion.replace.mockReset(); navegacion.back.mockReset();
  desconectar = configureApiAuth({ getSession: () => sesion, refreshSession: renovar, onSessionExpired: vi.fn() });
});
afterEach(() => desconectar());

const fallo = (estado: number, codigo: string, mensaje: string) => Response.json({ codigo, mensaje, timestamp: "2026-12-08T12:00:00Z" }, { status: estado });
const rechazoCupo = () => fallo(409, "LIMITE_MASCOTAS_ALCANZADO", "Alcanzaste el límite de 5 mascotas del plan gratuito.");
const cincoPropias = () => [1, 2, 3, 4, 5].map((numero) => mascota({ idMascota: `10000000-0000-4000-8000-${String(numero).padStart(12, "0")}`, nombre: `Propia ${numero}` }));

/** Respuestas HTTP controladas: no reproduce ni pretende validar reglas del backend. */
function servidor(iniciales: Pet[], respuestas: { post?: () => Response; put?: () => Response; borrar?: () => Response } = {}) {
  let datos = [...iniciales];
  const peticion = vi.fn<typeof fetch>(async (entrada, opciones) => {
    expect(new Headers(opciones?.headers).get("Authorization")).toBe("Bearer acceso-ficticio");
    const ruta = new URL(String(entrada)).pathname;
    const metodo = opciones?.method ?? "GET";
    if (metodo === "GET" && ruta === "/mascotas") return Response.json(datos);
    const id = ruta.startsWith("/mascotas/") ? ruta.slice("/mascotas/".length) : "";
    const actual = datos.find((pet) => pet.idMascota === id);
    if (metodo === "GET" && id) return actual ? Response.json(actual) : fallo(404, "RECURSO_NO_ENCONTRADO", "Mascota no encontrada");
    if (metodo === "POST" && ruta === "/mascotas") {
      if (respuestas.post) return respuestas.post();
      const pedido = JSON.parse(String(opciones?.body)) as PetRequest;
      const creada = mascota({ ...pedido, idMascota: ID_OTRA });
      datos = [...datos, creada]; return Response.json(creada, { status: 201 });
    }
    if (metodo === "PUT" && actual) {
      if (respuestas.put) return respuestas.put();
      const pedido = JSON.parse(String(opciones?.body)) as PetRequest;
      const actualizada = { ...actual, ...pedido };
      datos = datos.map((pet) => pet.idMascota === id ? actualizada : pet);
      return Response.json(actualizada);
    }
    if (metodo === "DELETE" && actual) {
      if (respuestas.borrar) return respuestas.borrar();
      expect(opciones?.body).toBeUndefined();
      datos = datos.filter((pet) => pet.idMascota !== id); return new Response(null, { status: 204 });
    }
    throw new Error(`Petición no prevista: ${metodo} ${ruta}`);
  });
  vi.stubGlobal("fetch", peticion);
  return peticion;
}
type Peticion = ReturnType<typeof servidor>;
const llamadas = (peticion: Peticion, metodo: string) => peticion.mock.calls.filter(([, opciones]) => (opciones?.method ?? "GET") === metodo);
function pedido(peticion: Peticion, metodo: string): Record<string, unknown> {
  const escrituras = llamadas(peticion, metodo);
  expect(escrituras).toHaveLength(1);
  return JSON.parse(String(escrituras[0]![1]?.body)) as Record<string, unknown>;
}
function Aplicacion({ ruta }: { ruta: string }) {
  const control = usePets(true);
  return ruta === "/mascotas" ? <PetsView controller={control} /> : <PetDetailView key={ruta} id={ruta.split("/")[2]!} controller={control} clinicalEventsController={controladorClinico()} />;
}
function mostrar(ruta = "/mascotas") {
  const vista = render(<Aplicacion ruta={ruta} />);
  const ir = (destino: string) => vista.rerender(<Aplicacion ruta={destino} />);
  navegacion.push.mockImplementation(ir); navegacion.replace.mockImplementation(ir);
  navegacion.back.mockImplementation(() => ir("/mascotas"));
  return vista;
}
async function alta(usuario: ReturnType<typeof userEvent.setup>, nombre = "Nueva QA") {
  await usuario.click((await screen.findAllByRole("button", { name: "Agregar mascota" }))[0]!);
  await usuario.type(screen.getByRole("textbox", { name: /^Nombre/ }), nombre);
  await usuario.type(screen.getByRole("textbox", { name: /^Especie/ }), "Perro");
}
const guardar = (usuario: ReturnType<typeof userEvent.setup>) => usuario.click(screen.getByRole("button", { name: "Guardar" }));
async function editar(usuario: ReturnType<typeof userEvent.setup>, nombre: string) {
  await usuario.click((await screen.findAllByRole("button", { name: "Editar mascota" }))[0]!);
  await usuario.clear(screen.getByRole("textbox", { name: /^Nombre/ }));
  await usuario.type(screen.getByRole("textbox", { name: /^Nombre/ }), nombre);
}
async function eliminar(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(await screen.findByRole("button", { name: "Eliminar mascota" }));
  await usuario.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Eliminar" }));
}

describe("QA-MAS-01: formulario, HTTP y estado real del front", () => {
  it("G01: alta mínima usa el UUID recibido y DELETE 204 se confirma en listado y detalle 404", async () => {
    const peticion = servidor([]); const usuario = userEvent.setup();
    const vista = mostrar(); await alta(usuario); await guardar(usuario);
    expect(await screen.findByRole("heading", { name: "Nueva QA", level: 1 })).toBeDefined();
    expect(navegacion.push).toHaveBeenCalledExactlyOnceWith(`/mascotas/${ID_OTRA}`);
    expect(pedido(peticion, "POST")).toEqual({ nombre: "Nueva QA", especie: "Perro", raza: null, fechaNacimiento: null, fechaAproximada: false, edadValor: null, edadUnidad: null, pesoActual: null, notas: null });
    expect(llamadas(peticion, "POST")[0]![0]).toBe("https://api.mascotas.test/mascotas");
    await eliminar(usuario);
    expect(await screen.findByText("Todavía no cargaste mascotas")).toBeDefined();
    expect(llamadas(peticion, "DELETE")[0]![0]).toBe(`https://api.mascotas.test/mascotas/${ID_OTRA}`);
    expect(navegacion.replace).toHaveBeenCalledExactlyOnceWith("/mascotas");
    vista.unmount();
    const recarga = mostrar();
    expect(await screen.findByText("Todavía no cargaste mascotas")).toBeDefined();
    recarga.unmount(); mostrar(`/mascotas/${ID_OTRA}`);
    expect(await screen.findByText("Mascota no encontrada")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Eliminar mascota" })).toBeNull();
  });

  it("A01/A02: un 409 de cupo conserva borrador y cinco UUID, sin éxito, incluso tras recargar", async () => {
    const propias = cincoPropias(); const peticion = servidor(propias, { post: rechazoCupo });
    const usuario = userEvent.setup(); const vista = mostrar();
    await alta(usuario, "Sexta QA");
    await usuario.type(screen.getByRole("textbox", { name: "Raza" }), "Mestiza");
    await usuario.type(screen.getByRole("textbox", { name: "Notas" }), "Borrador conservado");
    await guardar(usuario);
    expect((await screen.findByRole("alert")).textContent).toBe("Alcanzaste el límite de 5 mascotas del plan gratuito.");
    expect((screen.getByRole("textbox", { name: /^Nombre/ }) as HTMLInputElement).value).toBe("Sexta QA");
    expect((screen.getByRole("textbox", { name: /^Especie/ }) as HTMLInputElement).value).toBe("Perro");
    expect((screen.getByRole("textbox", { name: "Raza" }) as HTMLInputElement).value).toBe("Mestiza");
    expect((screen.getByRole("textbox", { name: "Notas" }) as HTMLTextAreaElement).value).toBe("Borrador conservado");
    expect((screen.getByRole("button", { name: "Guardar" }) as HTMLButtonElement).disabled).toBe(false);
    expect(llamadas(peticion, "POST")).toHaveLength(1); expect(navegacion.push).not.toHaveBeenCalled();
    const idsVisibles = () => screen.getAllByRole("link", { name: /Propia/ }).map((enlace) => enlace.getAttribute("href"));
    expect(idsVisibles()).toEqual(propias.map((pet) => `/mascotas/${pet.idMascota}`));
    await guardar(usuario); expect(llamadas(peticion, "POST")).toHaveLength(2);
    expect(screen.getByRole("dialog")).toBeDefined();
    await usuario.click(screen.getByRole("button", { name: "Cancelar" }));
    vista.unmount(); mostrar();
    await screen.findByRole("link", { name: /Propia 1/ });
    expect(idsVisibles()).toEqual(propias.map((pet) => `/mascotas/${pet.idMascota}`));
    expect(llamadas(peticion, "GET")).toHaveLength(2);
  });

  it.each([
    { caso: "A03", datos: { fechaNacimiento: "2021-03-14", fechaAproximada: true, edadValor: null, edadUnidad: null } },
    { caso: "A04", datos: { fechaNacimiento: null, fechaAproximada: true, edadValor: 3, edadUnidad: "anios" } },
  ])("$caso: renombrar conserva todos los datos y omite cambios de imagen", async ({ datos }) => {
    const original = mascota({ ...datos, raza: "Siamés", pesoActual: 4.25, notas: "Observaciones\nSegunda línea", fotoPerfil: "https://imagenes.test/luna.jpg" });
    const peticion = servidor([original]); const usuario = userEvent.setup();
    const vista = mostrar(`/mascotas/${ID_MASCOTA}`);
    await editar(usuario, "Nombre actualizado"); await guardar(usuario);
    expect(await screen.findByText("Mascota actualizada correctamente")).toBeDefined();
    expect(pedido(peticion, "PUT")).toEqual({ nombre: "Nombre actualizado", especie: original.especie, raza: original.raza,
      fechaNacimiento: original.fechaNacimiento, fechaAproximada: original.fechaAproximada, edadValor: original.edadValor,
      edadUnidad: original.edadUnidad, pesoActual: original.pesoActual, notas: original.notas });
    expect(llamadas(peticion, "PUT")[0]![0]).toBe(`https://api.mascotas.test/mascotas/${ID_MASCOTA}`);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: "Nombre actualizado", level: 1 })).toBeDefined();
    vista.unmount(); mostrar(`/mascotas/${ID_MASCOTA}`);
    expect(await screen.findByRole("heading", { name: "Nombre actualizado", level: 1 })).toBeDefined();
    await editar(usuario, "Nombre actualizado");
    expect((screen.getByLabelText("Raza") as HTMLInputElement).value).toBe(original.raza);
    expect((screen.getByLabelText("Notas") as HTMLTextAreaElement).value).toBe(original.notas);
    expect((screen.getByLabelText("Peso actual (kg)") as HTMLInputElement).value).toBe("4.25");
    if (datos.fechaNacimiento) {
      expect((screen.getByLabelText("Fecha de nacimiento") as HTMLInputElement).value).toBe(datos.fechaNacimiento);
      expect((screen.getByLabelText("La fecha es aproximada") as HTMLInputElement).checked).toBe(true);
    } else {
      expect((screen.getByRole("spinbutton", { name: "Edad" }) as HTMLInputElement).value).toBe("3");
      expect(within(screen.getByRole("combobox", { name: "Unidad" })).getByRole("option", { selected: true }).textContent).toBe("Años");
    }
    expect(screen.getByLabelText("Nombre actualizado, Gato").querySelector("img")?.getAttribute("src")).toBe(original.fotoPerfil);
  });

  it("A05: listado HTTP conserva propias y compartidas homónimas por UUID", async () => {
    servidor([mascota(), mascota({ idMascota: ID_OTRA, propietarioId: ID_AJENO })]); mostrar();
    const enlaces = await screen.findAllByRole("link", { name: /Luna/ });
    expect(enlaces.map((enlace) => enlace.getAttribute("href"))).toEqual([`/mascotas/${ID_MASCOTA}`, `/mascotas/${ID_OTRA}`]);
  });

  it("A06: GET 404 en montaje nuevo no inventa ficha ni ofrece acciones ni repite consultas", async () => {
    const peticion = servidor([]); mostrar(`/mascotas/${ID_MASCOTA}`);
    expect(await screen.findByText("Mascota no encontrada")).toBeDefined();
    expect(screen.getByText("No pudimos cargar la mascota")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Editar mascota" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Eliminar mascota" })).toBeNull();
    expect(peticion.mock.calls.map(([ruta]) => String(ruta)).sort()).toEqual(["https://api.mascotas.test/mascotas", `https://api.mascotas.test/mascotas/${ID_MASCOTA}`].sort());
    expect(renovar).not.toHaveBeenCalled();
  });

  it("A07: PUT 403 conserva formulario y datos confirmados, sin éxito ni refresh", async () => {
    const peticion = servidor([mascota()], { put: () => fallo(403, "ACCESO_DENEGADO", "No podés editar esta mascota") });
    const usuario = userEvent.setup(); mostrar(`/mascotas/${ID_MASCOTA}`);
    await editar(usuario, "Cambio rechazado"); await guardar(usuario);
    expect((await screen.findByRole("alert")).textContent).toBe("No podés editar esta mascota");
    expect(screen.getByRole("heading", { name: "Luna", level: 1 })).toBeDefined();
    expect(screen.queryByText("Mascota actualizada correctamente")).toBeNull();
    expect((screen.getByRole("textbox", { name: /^Nombre/ }) as HTMLInputElement).value).toBe("Cambio rechazado");
    expect(llamadas(peticion, "PUT")).toHaveLength(1); expect(renovar).not.toHaveBeenCalled();
    await usuario.click(screen.getByRole("button", { name: "Cancelar" }));
    await usuario.click(screen.getByRole("button", { name: "Volver" }));
    expect(await screen.findByRole("link", { name: /Luna/ })).toBeDefined();
    expect(screen.queryByRole("link", { name: /Cambio rechazado/ })).toBeNull();
  });

  it("A08: DELETE 403 conserva diálogo y mascota, sin navegación de éxito ni refresh", async () => {
    const peticion = servidor([mascota()], { borrar: () => fallo(403, "ACCESO_DENEGADO", "No podés eliminar esta mascota") });
    const usuario = userEvent.setup(); mostrar(`/mascotas/${ID_MASCOTA}`); await eliminar(usuario);
    const dialogo = screen.getByRole("alertdialog");
    expect((await within(dialogo).findByRole("alert")).textContent).toBe("No podés eliminar esta mascota");
    expect((within(dialogo).getByRole("button", { name: "Eliminar" }) as HTMLButtonElement).disabled).toBe(false);
    expect(navegacion.replace).not.toHaveBeenCalled(); expect(renovar).not.toHaveBeenCalled();
    expect(llamadas(peticion, "DELETE")).toHaveLength(1);
    await usuario.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    await usuario.click(screen.getByRole("button", { name: "Volver" }));
    expect(await screen.findByRole("link", { name: /Luna/ })).toBeDefined();
  });

  it.each(["Familia", "Cuidador"] as const)("G02: %s consulta compartida sin acciones de editar/eliminar ni escrituras HTTP", async (perfil) => {
    cuenta.perfil = perfil;
    const peticion = servidor([mascota({ propietarioId: ID_AJENO })]); const usuario = userEvent.setup(); mostrar();
    await usuario.click(await screen.findByRole("link", { name: /Luna/ }));
    expect(await screen.findByRole("heading", { name: "Luna", level: 1 })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Editar mascota" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Eliminar mascota" })).toBeNull();
    expect(llamadas(peticion, "PUT")).toHaveLength(0); expect(llamadas(peticion, "DELETE")).toHaveLength(0);
    expect(llamadas(peticion, "GET")).toHaveLength(2);
  });

  it.each([false, true])("G03: alta con más de cinco visibles respeta un 201 del servidor (Premium=%s)", async (premium) => {
    cuenta.premium = premium;
    const propias = cincoPropias();
    const iniciales = premium ? propias : [...propias.slice(0, 4), mascota({ idMascota: ID_MASCOTA, propietarioId: ID_AJENO, nombre: "Compartida 1" }), mascota({ idMascota: "33333333-3333-4333-8333-333333333333", propietarioId: ID_AJENO, nombre: "Compartida 2" })];
    const peticion = servidor(iniciales); const usuario = userEvent.setup(); mostrar();
    await alta(usuario); await guardar(usuario);
    expect(await screen.findByRole("heading", { name: "Nueva QA", level: 1 })).toBeDefined();
    expect(llamadas(peticion, "POST")).toHaveLength(1);
    await usuario.click(screen.getByRole("button", { name: "Volver" }));
    expect(await screen.findByRole("link", { name: /Nueva QA/ })).toBeDefined();
    expect(screen.getAllByRole("link")).toHaveLength(iniciales.length + 1);
  });

  it("G04: tras un DELETE 204 se puede crear el reemplazo y recargar el listado", async () => {
    const originales = cincoPropias(); const peticion = servidor(originales);
    const usuario = userEvent.setup();
    const vista = mostrar(`/mascotas/${originales[0]!.idMascota}`);
    await eliminar(usuario);
    await screen.findByRole("link", { name: /Propia 2/ });
    expect(screen.queryByRole("link", { name: /Propia 1/ })).toBeNull();
    await alta(usuario, "Reemplazo QA"); await guardar(usuario);
    expect(await screen.findByRole("heading", { name: "Reemplazo QA", level: 1 })).toBeDefined();
    expect(llamadas(peticion, "DELETE")).toHaveLength(1);
    expect(llamadas(peticion, "POST")).toHaveLength(1);
    vista.unmount(); mostrar();
    await screen.findByRole("link", { name: /Reemplazo QA/ });
    expect(screen.getAllByRole("link").map((enlace) => enlace.getAttribute("href"))).toEqual([
      ...originales.slice(1).map((pet) => `/mascotas/${pet.idMascota}`), `/mascotas/${ID_OTRA}`,
    ]);
  });
});
