import type { AnchorHTMLAttributes } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PetsView } from "@/components/screens/pets-view";
import { PetDetailView } from "@/components/screens/pet-detail-view";
import { ApiError } from "@/lib/api/api-error";
import { controlador, controladorClinico, diferida, ID_AJENO, ID_MASCOTA, ID_OTRA, mascota } from "./datos";
import type { Pet } from "@/features/pets/types";

vi.mock("@/features/cuidado-compartido/cuidado-compartido-context", () => ({ useCuidadoCompartido: () => ({ estado: "listo", vinculos: [], consultado: false, error: null, recargar: vi.fn() }) }));

const sesion = vi.hoisted(() => ({ usuarioId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }));
afterEach(() => { sesion.usuarioId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"; });

const navegacion = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navegacion, usePathname: () => "/mascotas" }));
vi.mock("next/link", () => ({ default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} /> }));
vi.mock("@/features/auth/auth-context", () => ({ useAuth: () => ({ status: "authenticated", user: { idUsuario: sesion.usuarioId, esPremium: false } }) }));
// El historial clínico tiene suite propia; aquí solo se conserva la identidad recibida.
vi.mock("@/features/clinical-events/clinical-history", () => ({ ClinicalHistory: ({ petId }: { petId: string }) => <section aria-label="Historial clínico">{petId}</section> }));

describe("Listado y detalle según datos y estado", () => {
  it("listado vacío muestra estado vacío y permite abrir el alta", async () => {
    const usuario = userEvent.setup();
    render(<PetsView controller={controlador()} />);
    expect(screen.getByText("Todavía no cargaste mascotas")).toBeDefined();
    await usuario.click(screen.getAllByRole("button", { name: "Agregar mascota" })[0]!);
    expect(screen.getByRole("dialog", { name: "Agregar mascota" })).toBeDefined();
  });

  it("carga y error se presentan como estados distintos; permite reintentar", async () => {
    const control = controlador({ status: "loading" });
    const vista = render(<PetsView controller={control} />);
    expect(screen.getByText("Cargando mascotas")).toBeDefined();
    vista.rerender(<PetsView controller={{ ...control, status: "error", error: new ApiError("Sin conexión", { kind: "network" }) }} />);
    expect(screen.getByText("No pudimos cargar tus mascotas")).toBeDefined();
    await userEvent.setup().click(screen.getByRole("button", { name: "Reintentar" }));
    expect(control.reload).toHaveBeenCalledOnce();
  });

  it("homónimos llevan a sus IDs respectivos, sin usar el nombre como identidad", () => {
    render(<PetsView controller={controlador({ pets: [mascota(), mascota({ idMascota: ID_OTRA })] })} />);
    const enlaces = screen.getAllByRole("link", { name: /Luna/ });
    expect(enlaces.map((e) => e.getAttribute("href"))).toEqual(["/mascotas/" + ID_MASCOTA, "/mascotas/" + ID_OTRA]);
  });

  it("alta válida navega al ID que devuelve el servidor", async () => {
    const control = controlador({ createPet: vi.fn(async () => mascota({ idMascota: ID_OTRA })) });
    render(<PetsView controller={control} />);
    const usuario = userEvent.setup();
    await usuario.click(screen.getAllByRole("button", { name: "Agregar mascota" })[0]!);
    await usuario.type(screen.getByRole("textbox", { name: /^Nombre/ }), "Luna");
    await usuario.type(screen.getByRole("textbox", { name: /^Especie/ }), "Gato");
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(navegacion.push).toHaveBeenCalledWith("/mascotas/" + ID_OTRA));
  });

  it("detalle con peso null no muestra cero ni undefined", async () => {
    render(<PetDetailView id={ID_MASCOTA} controller={controlador({ pets: [mascota()] })} clinicalEventsController={controladorClinico()} />);
    expect(await screen.findByText("No informado")).toBeDefined();
    expect(screen.queryByText("0 kg")).toBeNull();
    expect(screen.queryByText("undefined kg")).toBeNull();
  });

  it("GET detalle rechazado por permisos no fabrica una mascota", async () => {
    const control = controlador({ loadPet: vi.fn(async () => { throw new ApiError("Acceso denegado", { kind: "backend", status: 403 }); }) });
    render(<PetDetailView id={ID_MASCOTA} controller={control} clinicalEventsController={controladorClinico()} />);
    expect(await screen.findByText("Acceso denegado")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Eliminar mascota" })).toBeNull();
  });

  it("CU13/CU14: una mascota compartida no ofrece editar ni eliminar como propietario", async () => {
    const ajena = mascota({ propietarioId: ID_AJENO });
    const control = controlador({ pets: [ajena], loadPet: vi.fn(async () => ajena) });
    render(<PetDetailView id={ID_MASCOTA} controller={control} clinicalEventsController={controladorClinico()} />);
    await waitFor(() => expect(control.loadPet).toHaveBeenCalledOnce());
    expect(screen.queryAllByRole("button", { name: "Editar mascota" })).toHaveLength(0);
    expect(screen.queryAllByRole("button", { name: "Eliminar mascota" })).toHaveLength(0);
  });

  it("el propietario puede editar y el diálogo desaparece si cambia la sesión", async () => {
    const control = controlador({ pets: [mascota()] });
    const clinico = controladorClinico();
    const vista = render(<PetDetailView id={ID_MASCOTA} controller={control} clinicalEventsController={clinico} />);
    const usuario = userEvent.setup();
    expect(screen.getByRole("button", { name: "Eliminar mascota" })).toBeDefined();
    await usuario.click(screen.getAllByRole("button", { name: "Editar mascota" })[0]!);
    expect(screen.getByRole("dialog", { name: "Editar mascota" })).toBeDefined();

    sesion.usuarioId = ID_AJENO;
    vista.rerender(<PetDetailView id={ID_MASCOTA} controller={control} clinicalEventsController={clinico} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryAllByRole("button", { name: "Editar mascota" })).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Eliminar mascota" })).toBeNull();
    expect(control.updatePet).not.toHaveBeenCalled();
    expect(control.deletePet).not.toHaveBeenCalled();
  });
  it("una respuesta tardía del detalle anterior no sustituye la mascota de la ruta actual", async () => {
    const primera = diferida<Pet>();
    const segunda = diferida<Pet>();
    const control = controlador({ loadPet: vi.fn((id: string) => id === ID_MASCOTA ? primera.promesa : segunda.promesa) });
    const clinico = controladorClinico();
    const vista = render(<PetDetailView id={ID_MASCOTA} controller={control} clinicalEventsController={clinico} />);
    await waitFor(() => expect(control.loadPet).toHaveBeenCalledWith(ID_MASCOTA, expect.any(AbortSignal)));
    vista.rerender(<PetDetailView id={ID_OTRA} controller={control} clinicalEventsController={clinico} />);
    await waitFor(() => expect(control.loadPet).toHaveBeenCalledWith(ID_OTRA, expect.any(AbortSignal)));
    await act(async () => segunda.resolver(mascota({ idMascota: ID_OTRA, nombre: "Nala" })));
    expect(await screen.findByRole("heading", { name: "Nala", level: 2 })).toBeDefined();
    await act(async () => primera.resolver(mascota({ nombre: "Luna" })));
    expect(screen.getByRole("heading", { name: "Nala", level: 2 })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Luna", level: 2 })).toBeNull();
  });
});

describe("Vigencia de las lecturas del detalle", () => {
  it.each([403, 500])("un error tardío %s no borra la mascota actual ni finaliza su carga", async (status) => {
    const anterior = diferida<Pet>();
    const actual = diferida<Pet>();
    const cargar = vi.fn<(id: string, signal?: AbortSignal) => Promise<Pet>>((id) => id === ID_MASCOTA ? anterior.promesa : actual.promesa);
    const control = controlador({ pets: [mascota({ idMascota: ID_OTRA, nombre: "Nala" })], loadPet: cargar });
    const clinico = controladorClinico();
    const vista = render(<PetDetailView id={ID_MASCOTA} controller={control} clinicalEventsController={clinico} />);
    await waitFor(() => expect(cargar).toHaveBeenCalledTimes(1));
    const signalAnterior = cargar.mock.calls[0]![1]!;
    vista.rerender(<PetDetailView id={ID_OTRA} controller={control} clinicalEventsController={clinico} />);
    await waitFor(() => expect(cargar).toHaveBeenCalledTimes(2));
    expect(signalAnterior.aborted).toBe(true);
    await act(async () => anterior.rechazar(new ApiError("Error de la mascota anterior", { kind: "backend", status })));
    expect(screen.getByRole("heading", { name: "Nala", level: 2 })).toBeDefined();
    expect(screen.queryByText("Error de la mascota anterior")).toBeNull();
    expect(screen.getByText("Actualizando información…")).toBeDefined();
    await act(async () => actual.resolver(mascota({ idMascota: ID_OTRA, nombre: "Nala" })));
    expect(screen.queryByText("Actualizando información…")).toBeNull();
  });

  it("al cambiar de ruta oculta el detalle anterior y al salir cancela la nueva lectura", async () => {
    const pendiente = diferida<Pet>();
    const cargar = vi.fn<(id: string, signal?: AbortSignal) => Promise<Pet>>(() => pendiente.promesa);
    const control = controlador({ pets: [mascota()], loadPet: cargar });
    const clinico = controladorClinico();
    const vista = render(<PetDetailView id={ID_MASCOTA} controller={control} clinicalEventsController={clinico} />);
    await waitFor(() => expect(cargar).toHaveBeenCalledTimes(1));
    vista.rerender(<PetDetailView id={ID_OTRA} controller={control} clinicalEventsController={clinico} />);
    expect(screen.queryByRole("heading", { name: "Luna", level: 2 })).toBeNull();
    await waitFor(() => expect(cargar).toHaveBeenCalledTimes(2));
    const signal = cargar.mock.calls[1]![1]!;
    expect(signal.aborted).toBe(false);
    vista.unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => pendiente.resolver(mascota()));
  });
});

describe("Eliminación: confirmación y recuperación", () => {
  async function confirmar() {
    const control = controlador({ pets: [mascota()] });
    const usuario = userEvent.setup();
    render(<PetDetailView id={ID_MASCOTA} controller={control} clinicalEventsController={controladorClinico()} />);
    await usuario.click(screen.getByRole("button", { name: "Eliminar mascota" }));
    return { control, usuario, dialogo: screen.getByRole("alertdialog") };
  }

  it("CU14: abrir y cancelar no ejecuta DELETE", async () => {
    const { control, usuario, dialogo } = await confirmar();
    expect(control.deletePet).not.toHaveBeenCalled();
    await usuario.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    expect(control.deletePet).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("CU14: confirmar elimina únicamente el ID mostrado", async () => {
    const { control, usuario, dialogo } = await confirmar();
    await usuario.click(within(dialogo).getByRole("button", { name: "Eliminar" }));
    expect(control.deletePet).toHaveBeenCalledExactlyOnceWith(ID_MASCOTA);
    expect(navegacion.replace).toHaveBeenCalledWith("/mascotas");
  });

  it("DELETE rechazado conserva el diálogo y permite reintentar", async () => {
    const { control, usuario, dialogo } = await confirmar();
    vi.mocked(control.deletePet).mockRejectedValueOnce(new Error("No se pudo eliminar"));
    await usuario.click(within(dialogo).getByRole("button", { name: "Eliminar" }));
    expect((await within(dialogo).findByRole("alert")).textContent).toContain("No se pudo eliminar");
    expect(navegacion.replace).not.toHaveBeenCalled();
    expect((within(dialogo).getByRole("button", { name: "Eliminar" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("CU14 paso 4: advierte que las personas con acceso compartido perderán el acceso", async () => {
    const { dialogo } = await confirmar();
    expect(within(dialogo).getByText("Las personas con las que compartiste esta mascota también perderán el acceso a ella.")).toBeDefined();
  });

  it("CU14 paso 5: ofrece exportar el historial antes de eliminar", async () => {
    const { dialogo } = await confirmar();
    const opciones = within(dialogo);
    const accion = opciones.queryByRole("button", { name: /descargar historial clínico/i }) ?? opciones.queryByRole("link", { name: /descargar historial clínico/i });
    expect(accion).not.toBeNull();
  });
});
