import type { AnchorHTMLAttributes, ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { CuidadoCompartidoProvider, useCuidadoCompartido } from "@/features/cuidado-compartido/cuidado-compartido-context";
import { consultarCuidadoCompartido } from "@/features/cuidado-compartido/api";
import { ClinicalHistory } from "@/features/clinical-events/clinical-history";
import { ClinicalEventDetailDialog } from "@/features/clinical-events/clinical-event-detail-dialog";
import { ReminderConfirmationButton } from "@/features/reminders/reminder-confirmation-button";
import { ReminderDetailDialog } from "@/features/reminders/reminder-detail-dialog";
import { RemindersView } from "@/components/screens/reminders-view";
import { AlbumDetailView } from "@/components/screens/album-detail-view";
import { AlbumsView } from "@/components/screens/albums-view";
import { AlbumsProvider } from "@/features/albums/albums-context";
import { PetsProvider } from "@/features/pets/pets-context";
import { PetFormDialog } from "@/features/pets/pet-form-dialog";
import { PetDetailView } from "@/components/screens/pet-detail-view";
import type { AlbumsController } from "@/features/albums/use-albums";
import type { RemindersController } from "@/features/reminders/use-reminders";
import type { Reminder } from "@/features/reminders/types";
import { listPhotosByAlbum, getPhoto, deletePhoto } from "@/features/photos/api";
import { ApiError } from "@/lib/api/api-error";
import { controlador, controladorClinico, mascota, solicitud, diferida } from "../mascotas/datos";
import { album, recordatorio, evento, foto } from "../compartido/datos";
import { bandeja, USUARIO, vinculo } from "./datos";

const sesion = vi.hoisted(() => ({ premium: false, usuarioId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }));
vi.mock("@/features/auth/auth-context", () => ({ useAuth: () => ({ user: { idUsuario: sesion.usuarioId, esPremium: sesion.premium } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), back: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/mascotas" }));
vi.mock("next/link", () => ({ default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} /> }));
vi.mock("@/features/cuidado-compartido/api", () => ({ consultarCuidadoCompartido: vi.fn() }));
vi.mock("@/features/photos/api", () => ({ listPhotosByAlbum: vi.fn(), getPhoto: vi.fn(), createPhoto: vi.fn(), deletePhoto: vi.fn() }));
const propia = mascota();
const compartida = mascota({ propietarioId: "otro", nombre: "Compartida" });
const aviso: Reminder = { ...recordatorio, mascotaId: propia.idMascota, mascotaNombre: propia.nombre };
const recuerdo = { ...album, mascotaId: propia.idMascota, mascotas: [{ mascotaId: propia.idMascota, nombreMascota: propia.nombre, mascotaEliminada: false }] };
const clinico = { ...evento, mascotaId: propia.idMascota, mascotaNombre: propia.nombre };
function recordatorios(cambios: Partial<RemindersController> = {}): RemindersController {
  return { reminders: [aviso], status: "success", error: null, reload: vi.fn(async () => {}),
    createReminder: vi.fn(async () => aviso), getReminder: vi.fn(async () => aviso), updateReminder: vi.fn(async () => aviso),
    updateReminderState: vi.fn(async () => aviso), confirmReminder: vi.fn(async () => aviso), unconfirmReminder: vi.fn(async () => aviso), deleteReminder: vi.fn(async () => {}), ...cambios };
}
function albumes(): AlbumsController {
  return { albums: [recuerdo], status: "success", error: null, reload: vi.fn(async () => {}),
    createAlbum: vi.fn(async () => recuerdo), getAlbum: vi.fn(async () => recuerdo), updateAlbum: vi.fn(async () => recuerdo),
    deleteAlbum: vi.fn(async () => {}), changePhotoCount: vi.fn() };
}
function Estado() { return <output data-testid="estado">{useCuidadoCompartido().estado}</output>; }
async function mostrar(contenido: ReactNode, perfil?: "Familia" | "Cuidador") {
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja(perfil ? [vinculo({ perfil })] : []));
  const vista = render(<CuidadoCompartidoProvider usuarioId={USUARIO} ruta="/mascotas"><Estado />{contenido}</CuidadoCompartidoProvider>);
  await waitFor(() => expect(screen.getByTestId("estado").textContent).toBe("listo"));
  return vista;
}
beforeEach(() => {
  sesion.premium = false; sesion.usuarioId = USUARIO;
  vi.mocked(listPhotosByAlbum).mockResolvedValue([]);
  vi.mocked(getPhoto).mockResolvedValue(foto);
  vi.mocked(deletePhoto).mockResolvedValue();
});

it.each(["Familia", "Cuidador"] as const)("PR08: %s no edita ni elimina el perfil, sí consulta", async (perfil) => {
  const control = controlador({ pets: [compartida], loadPet: vi.fn(async () => compartida) });
  await mostrar(<PetDetailView id={compartida.idMascota} controller={control} clinicalEventsController={controladorClinico()} />, perfil);
  expect(screen.getByRole("heading", { name: "Compartida", level: 2 })).toBeDefined();
  expect(screen.queryByRole("button", { name: "Editar mascota" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Eliminar mascota" })).toBeNull();
  expect(control.updatePet).not.toHaveBeenCalled(); expect(control.deletePet).not.toHaveBeenCalled();
});
it.each(["Familia", "Cuidador"] as const)("PR09: historial %s muestra solamente gestión permitida", async (perfil) => {
  await mostrar(<ClinicalHistory pet={compartida} petId={compartida.idMascota} petName={compartida.nombre} controller={controladorClinico()} />, perfil);
  expect(screen.getByText("Sin eventos clínicos")).toBeDefined();
  expect(screen.queryAllByRole("button", { name: "Registrar evento" })).toHaveLength(perfil === "Familia" ? 2 : 0);
});
it.each(["Familia", "Cuidador"] as const)("PR09: detalle clínico %s conserva lectura y restringe editar/eliminar", async (perfil) => {
  const control = { ...controladorClinico(), getEvent: vi.fn(async () => clinico) };
  await mostrar(<ClinicalEventDetailDialog pet={compartida} petId={compartida.idMascota} petName={compartida.nombre} eventId={clinico.idEvento} controller={control} onClose={vi.fn()} onChanged={vi.fn()} />, perfil);
  expect(await screen.findAllByText("0.01 kg")).toHaveLength(2);
  expect(screen.queryAllByRole("button", { name: "Editar" })).toHaveLength(perfil === "Familia" ? 1 : 0);
  expect(screen.queryAllByRole("button", { name: "Eliminar" })).toHaveLength(perfil === "Familia" ? 1 : 0);
  expect(control.deleteEvent).not.toHaveBeenCalled();
});
it("PR14: Familiar pierde formulario al pasar a Cuidador, sin enviar el evento", async () => {
  const control = controladorClinico();
  const crear = vi.fn(async () => clinico); control.createEvent = crear;
  await mostrar(<ClinicalHistory pet={compartida} petId={compartida.idMascota} petName={compartida.nombre} controller={control} />, "Familia");
  await userEvent.click(screen.getAllByRole("button", { name: "Registrar evento" })[0]!);
  expect(screen.getByRole("dialog")).toBeDefined();
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja([vinculo({ perfil: "Cuidador" })]));
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(screen.queryByRole("dialog")).toBeNull(); expect(crear).not.toHaveBeenCalled();
});
it("PR14: revocación retira el detalle de mascota, manteniendo la sesión", async () => {
  const control = controlador({ pets: [compartida], loadPet: vi.fn(async () => compartida) });
  await mostrar(<PetDetailView id={compartida.idMascota} controller={control} clinicalEventsController={controladorClinico()} />, "Familia");
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja());
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(screen.getByText("Acceso no disponible")).toBeDefined();
  expect(screen.queryByRole("heading", { name: "Compartida", level: 2 })).toBeNull();
});
it("PR10/PR13: alta de recordatorio omite Cuidador y conserva propia y Familiar", async () => {
  const familiar = mascota({ idMascota: "f", propietarioId: "otro", nombre: "Familiar" });
  const cuidador = mascota({ idMascota: "c", propietarioId: "tercero", nombre: "Cuidador" });
  const lista = [propia, familiar, cuidador];
  const control = recordatorios({ reminders: [] });
  const vista = await mostrar(<RemindersView controller={control} petsController={controlador({ pets: lista })} />, "Familia");
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja([vinculo(), vinculo({ propietarioId: "tercero", perfil: "Cuidador" })]));
  await act(async () => window.dispatchEvent(new Event("focus")));
  await userEvent.click(screen.getAllByRole("button", { name: "Crear recordatorio" })[0]!);
  expect(within(screen.getByLabelText("Mascota")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Luna", "Familiar"]);
  vista.unmount();
});
it.each(["Familia", "Cuidador"] as const)("PR10: detalle de recordatorio %s aplica gestión y cambios de estado", async (perfil) => {
  const control = recordatorios();
  await mostrar(<ReminderDetailDialog reminderId={aviso.idRecordatorio} pets={[compartida]} controller={control} onClose={vi.fn()} />, perfil);
  await screen.findByText("Medicación 🐾");
  expect(screen.queryAllByRole("button", { name: "Editar" })).toHaveLength(perfil === "Familia" ? 1 : 0);
  expect(screen.queryAllByRole("button", { name: "Cambiar estado" })).toHaveLength(perfil === "Familia" ? 1 : 0);
  expect(control.updateReminderState).not.toHaveBeenCalled();
});
it("PR13: Cuidador sin mascotas aptas no abre alta ni muestra FAB", async () => {
  await mostrar(<RemindersView controller={recordatorios({ reminders: [] })} petsController={controlador({ pets: [compartida] })} />, "Cuidador");
  expect(screen.queryByRole("button", { name: "Crear recordatorio" })).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
});
it.each(["propietario", "Familia", "Cuidador"] as const)("PR03/PR11: %s confirma cuando el servidor lo habilita", async (perfil) => {
  const control = recordatorios();
  await mostrar(<ReminderConfirmationButton pet={perfil === "propietario" ? propia : compartida} reminder={aviso} controller={control} />, perfil === "propietario" ? undefined : perfil);
  await userEvent.click(screen.getByRole("button", { name: "Confirmar " + aviso.titulo }));
  expect(control.confirmReminder).toHaveBeenCalledExactlyOnceWith(aviso.idRecordatorio); expect(control.unconfirmReminder).not.toHaveBeenCalled();
});
it.each(["propietario", "Familia", "Cuidador"] as const)("PR03/PR11: %s no confirma cuando puedeConfirmar=false", async (perfil) => {
  const control = recordatorios();
  await mostrar(<ReminderConfirmationButton pet={perfil === "propietario" ? propia : compartida} reminder={{ ...aviso, puedeConfirmar: false }} controller={control} />, perfil === "propietario" ? undefined : perfil);
  expect(screen.queryByRole("button")).toBeNull(); expect(control.confirmReminder).not.toHaveBeenCalled();
});
it.each(["propietario", "Familia", "Cuidador"] as const)("PR11: %s solo desconfirma si puede gestionar salud", async (perfil) => {
  const control = recordatorios();
  await mostrar(<ReminderConfirmationButton pet={perfil === "propietario" ? propia : compartida} reminder={{ ...aviso, confirmadoEn: aviso.creadoEn }} controller={control} />, perfil === "propietario" ? undefined : perfil);
  if (perfil === "Cuidador") { expect(screen.queryByRole("button")).toBeNull(); expect(screen.getByText("Confirmado")).toBeDefined(); }
  else { await userEvent.click(screen.getByRole("button", { name: "Desconfirmar " + aviso.titulo })); expect(control.unconfirmReminder).toHaveBeenCalledExactlyOnceWith(aviso.idRecordatorio); }
});
it("PR11: un envío pendiente no duplica confirmaciones", async () => {
  const pendiente = diferida<Reminder>(); const control = recordatorios({ confirmReminder: vi.fn(() => pendiente.promesa) });
  await mostrar(<ReminderConfirmationButton pet={compartida} reminder={aviso} controller={control} />, "Cuidador");
  const boton = screen.getByRole("button"); await userEvent.dblClick(boton);
  expect(control.confirmReminder).toHaveBeenCalledOnce(); await act(async () => pendiente.resolver(aviso));
});
it.each([403, 500] as const)("PR15: confirmación rechazada %s informa error y no anuncia éxito", async (status) => {
  const control = recordatorios({ confirmReminder: vi.fn(async () => { throw new ApiError("Rechazo controlado", { kind: "backend", status }); }) });
  await mostrar(<ReminderConfirmationButton pet={compartida} reminder={aviso} controller={control} />, "Cuidador");
  await userEvent.click(screen.getByRole("button"));
  expect(await screen.findByRole("alert")).toBeDefined(); expect(control.confirmReminder).toHaveBeenCalledOnce();
  expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(false);
});
it.each([false, true])("PR12: dueño Premium=%s ve gestión y eliminación correctas en álbum", async (premium) => {
  sesion.premium = premium;
  const control = albumes();
  await mostrar(<AlbumDetailView id={recuerdo.idAlbum} controller={control} />);
  await screen.findByText("Este álbum todavía no tiene fotos");
  expect(screen.queryAllByRole("button", { name: "Editar álbum" })).toHaveLength(premium ? 2 : 0);
  expect(screen.queryAllByRole("button", { name: "Agregar foto" })).toHaveLength(premium ? 2 : 0);
  expect(screen.getByRole("button", { name: "Eliminar álbum" })).toBeDefined();
});
it("WEB-ALB-01: el propietario sin Premium vigente conserva lectura y puede eliminar el álbum", async () => {
  const control = albumes();
  await mostrar(<AlbumDetailView id={recuerdo.idAlbum} controller={control} />);

  expect(screen.getByRole("heading", { name: recuerdo.nombre })).toBeDefined();
  expect(screen.getByRole("note").textContent).toContain("consultar y eliminar");
  expect(screen.queryByRole("button", { name: "Editar álbum" })).toBeNull();

  await userEvent.click(screen.getByRole("button", { name: "Eliminar álbum" }));
  await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Eliminar álbum" }));

  expect(control.deleteAlbum).toHaveBeenCalledExactlyOnceWith(recuerdo.idAlbum);
});
it.each(["Familia", "Cuidador"] as const)("PR12: invitado Premium %s no modifica álbumes ni fotos ajenas", async (perfil) => {
  sesion.premium = true;
  vi.mocked(listPhotosByAlbum).mockResolvedValue([foto]);
  const control = albumes();
  const ajeno = { ...recuerdo, propietarioId: compartida.propietarioId };
  control.albums = [ajeno]; control.getAlbum = vi.fn(async () => ajeno);
  await mostrar(<AlbumDetailView id={recuerdo.idAlbum} controller={control} />, perfil);
  await userEvent.click(await screen.findByRole("button", { name: "Ver detalle de la foto" }));
  expect(screen.queryByRole("button", { name: "Editar álbum" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Eliminar álbum" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Agregar foto" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Eliminar foto" })).toBeNull();
});
it("PR12: dueño Free puede borrar una foto sin Premium", async () => {
  vi.mocked(listPhotosByAlbum).mockResolvedValue([foto]);
  await mostrar(<AlbumDetailView id={recuerdo.idAlbum} controller={albumes()} />);
  await userEvent.click(await screen.findByRole("button", { name: "Ver detalle de la foto" }));
  await userEvent.click(screen.getByRole("button", { name: "Eliminar foto" }));
  await userEvent.click(screen.getByRole("button", { name: "Confirmar eliminación" }));
  expect(deletePhoto).toHaveBeenCalledExactlyOnceWith(foto.idFoto);
});
it("PR12: álbum sin mascota resoluble conserva lectura, sin inferir dueño por creadoPorId", async () => {
  const control = albumes();
  const ajeno = { ...recuerdo, propietarioId: "otro", creadoPorId: USUARIO };
  control.albums = [ajeno]; control.getAlbum = vi.fn(async () => ajeno);
  await mostrar(<AlbumDetailView id={recuerdo.idAlbum} controller={control} />);
  expect(screen.queryByRole("button", { name: "Eliminar álbum" })).toBeNull();
});
it("PR13: selector de nuevo álbum solo incluye mascotas propias aptas", async () => {
  sesion.premium = true;
  await mostrar(<PetsProvider value={controlador({ pets: [propia, { ...compartida, idMascota: "compartida" }] })}><AlbumsProvider value={albumes()}><AlbumsView /></AlbumsProvider></PetsProvider>, "Familia");
  await userEvent.click(screen.getByRole("button", { name: "Nuevo álbum" }));
  expect(within(screen.getByRole("dialog")).getAllByRole("checkbox").map((o) => o.getAttribute("value"))).toEqual([propia.idMascota]);
});
it.each([500, "red"] as const)("PR15: error %s al guardar conserva formulario y permite reintentar", async (caso) => {
  const fallo = caso === "red" ? new Error("Sin red") : new ApiError("No se guardó", { kind: "backend", status: caso });
  const control = controlador({ pets: [propia], loadPet: vi.fn(async () => propia), updatePet: vi.fn().mockRejectedValueOnce(fallo).mockResolvedValue(propia) });
  await mostrar(<PetDetailView id={propia.idMascota} controller={control} clinicalEventsController={controladorClinico()} />);
  await userEvent.click(screen.getAllByRole("button", { name: "Editar mascota" })[0]!);
  fireEvent.change(screen.getByLabelText(/^Nombre/), { target: { value: "Nombre conservado" } });
  await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
  expect(screen.getByRole("dialog")).toBeDefined(); expect((screen.getByLabelText(/^Nombre/) as HTMLInputElement).value).toBe("Nombre conservado");
  await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
  expect(control.updatePet).toHaveBeenCalledTimes(2); expect(screen.queryByRole("dialog")).toBeNull();
});
it("PR08: el propietario guarda un perfil con permisos calculados", async () => {
  const control = controlador({ pets: [propia], loadPet: vi.fn(async () => propia) });
  await mostrar(<PetDetailView id={propia.idMascota} controller={control} clinicalEventsController={controladorClinico()} />);
  await userEvent.click(screen.getAllByRole("button", { name: "Editar mascota" })[0]!);
  await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
  expect(control.updatePet).toHaveBeenCalledWith(propia.idMascota, expect.objectContaining({ nombre: solicitud().nombre }));
});

it("PR11: la tarjeta de ocurrencia conserva el identificador hasta el controlador", async () => {
  const control = recordatorios();
  await mostrar(<ReminderConfirmationButton pet={compartida} reminder={{ ...aviso, idOcurrencia: "ocurrencia-qa" }} controller={control} />, "Cuidador");
  await userEvent.click(screen.getByRole("button", { name: "Confirmar " + aviso.titulo }));
  expect(control.confirmReminder).toHaveBeenCalledExactlyOnceWith(aviso.idRecordatorio, "ocurrencia-qa");
});
it("PR14: un borrador clínico cerrado por pérdida de permisos no se reabre al recuperarlos", async () => {
  await mostrar(<ClinicalHistory pet={compartida} petId={compartida.idMascota} petName={compartida.nombre} controller={controladorClinico()} />, "Familia");
  await userEvent.click(screen.getAllByRole("button", { name: "Registrar evento" })[0]!);
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja([vinculo({ perfil: "Cuidador" })]));
  await act(async () => window.dispatchEvent(new Event("focus")));
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja([vinculo()]));
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(screen.queryByRole("dialog")).toBeNull(); expect(screen.getAllByRole("button", { name: "Registrar evento" })).toHaveLength(2);
});
it("PR14: revocación retira fotos y detalles de un álbum ya abierto", async () => {
  vi.mocked(listPhotosByAlbum).mockResolvedValue([foto]);
  const control = albumes();
  const ajeno = { ...recuerdo, propietarioId: compartida.propietarioId };
  control.albums = [ajeno]; control.getAlbum = vi.fn(async () => ajeno);
  await mostrar(<AlbumDetailView id={recuerdo.idAlbum} controller={control} />, "Familia");
  await userEvent.click(await screen.findByRole("button", { name: "Ver detalle de la foto" }));
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja());
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(screen.queryByRole("dialog")).toBeNull(); expect(screen.queryByRole("button", { name: "Ver detalle de la foto" })).toBeNull();
  expect(screen.getByText("Acceso no disponible")).toBeDefined();
});
it("PR15: un GET de mascota 403 retira también un detalle precargado", async () => {
  const control = controlador({ pets: [propia], loadPet: vi.fn(async () => { throw new ApiError("Acceso rechazado", { kind: "backend", status: 403 }); }) });
  await mostrar(<PetDetailView id={propia.idMascota} controller={control} clinicalEventsController={controladorClinico()} />);
  await screen.findByText("Acceso rechazado");
  expect(screen.queryByRole("heading", { name: propia.nombre, level: 2 })).toBeNull();
  expect(screen.queryByRole("button", { name: "Eliminar mascota" })).toBeNull();
});

it("PR08: un envío directo del formulario ajeno no modifica el perfil", async () => {
  sesion.usuarioId = "ajeno"; const guardar = vi.fn();
  render(<PetFormDialog pet={propia} onSave={guardar} onClose={vi.fn()} />);
  await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
  expect(guardar).not.toHaveBeenCalled(); expect(screen.getByRole("alert").textContent).toContain("Solo el propietario");
});
it("PR10: alterar el selector en el DOM no permite enviar una mascota de Cuidador", async () => {
  const noPermitida = mascota({ idMascota: "c", propietarioId: "otro" });
  const control = recordatorios();
  await mostrar(<RemindersView controller={control} petsController={controlador({ pets: [propia, noPermitida] })} />, "Cuidador");
  await userEvent.click(screen.getAllByRole("button", { name: "Crear recordatorio" })[0]!);
  const selector = screen.getByLabelText("Mascota");
  const opcion = document.createElement("option"); opcion.value = "c"; opcion.textContent = "Forzada";
  selector.appendChild(opcion); fireEvent.change(selector, { target: { value: "c" } });
  fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Intento no permitido" } });
  fireEvent.change(screen.getByLabelText("Fecha"), { target: { value: "2026-12-05" } });
  fireEvent.change(screen.getByLabelText("Hora"), { target: { value: "15:01" } });
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Crear recordatorio" }));
  expect(control.createReminder).not.toHaveBeenCalled(); expect(screen.getByRole("alert")).toBeDefined();
});

it("PR09: Familiar registra un evento clínico desde el formulario real", async () => {
  const control = { ...controladorClinico(), createEvent: vi.fn(async () => clinico) };
  await mostrar(<ClinicalHistory pet={compartida} petId={compartida.idMascota} petName={compartida.nombre} controller={control} />, "Familia");
  await userEvent.click(screen.getAllByRole("button", { name: "Registrar evento" })[0]!);
  fireEvent.change(screen.getByLabelText("Fecha"), { target: { value: "2026-12-05" } });
  fireEvent.change(screen.getByLabelText("Hora"), { target: { value: "14:00" } });
  fireEvent.change(screen.getByLabelText("Nombre de la vacuna"), { target: { value: "Vacuna QA" } });
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Registrar evento" }));
  expect(control.createEvent).toHaveBeenCalledWith(expect.objectContaining({ mascotaId: compartida.idMascota, tipo: "VACUNA", nombre: "Vacuna QA" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});
