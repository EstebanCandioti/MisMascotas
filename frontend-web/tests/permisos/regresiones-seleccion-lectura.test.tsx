import type { AnchorHTMLAttributes, ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { CuidadoCompartidoProvider, useCuidadoCompartido } from "@/features/cuidado-compartido/cuidado-compartido-context";
import { consultarCuidadoCompartido } from "@/features/cuidado-compartido/api";
import { RemindersView } from "@/components/screens/reminders-view";
import { AlbumDetailView } from "@/components/screens/album-detail-view";
import type { RemindersController } from "@/features/reminders/use-reminders";
import type { AlbumsController } from "@/features/albums/use-albums";
import { listPhotosByAlbum, getPhoto } from "@/features/photos/api";
import { controlador, mascota, diferida, ID_MASCOTA, ID_OTRA } from "../mascotas/datos";
import { bandeja, vinculo, USUARIO } from "./datos";
import { recordatorio, album, foto } from "../compartido/datos";
import type { Photo } from "@/features/photos/types";
vi.mock("@/features/auth/auth-context", () => ({ useAuth: () => ({ user: { idUsuario: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", esPremium: true } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), back: vi.fn() }), usePathname: () => "/recordatorios" }));
vi.mock("next/link", () => ({ default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} /> }));
vi.mock("@/features/cuidado-compartido/api", () => ({ consultarCuidadoCompartido: vi.fn() }));
vi.mock("@/features/photos/api", () => ({ listPhotosByAlbum: vi.fn(), getPhoto: vi.fn(), createPhoto: vi.fn(), deletePhoto: vi.fn() }));
const propia = mascota({ idMascota: ID_MASCOTA, nombre: "Milo propia" });
const familiar = mascota({ idMascota: ID_OTRA, propietarioId: "otro", nombre: "Luna compartida" });
function Estado() { return <output data-testid="estado">{useCuidadoCompartido().estado}</output>; }
async function mostrar(contenido: ReactNode) {
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja([vinculo()]));
  render(<CuidadoCompartidoProvider usuarioId={USUARIO} ruta="/recordatorios"><Estado />{contenido}</CuidadoCompartidoProvider>);
  await waitFor(() => expect(screen.getByTestId("estado").textContent).toBe("listo"));
}
it("no debe cambiar la mascota del borrador si el vínculo Familiar pasa a Cuidador", async () => {
  const aviso = { ...recordatorio, mascotaId: ID_MASCOTA, mascotaNombre: "Milo propia" };
  const control: RemindersController = {
    reminders: [], status: "success", error: null, reload: vi.fn(async () => {}),
    createReminder: vi.fn(async () => aviso), getReminder: vi.fn(async () => aviso), updateReminder: vi.fn(async () => aviso),
    updateReminderState: vi.fn(async () => aviso), confirmReminder: vi.fn(async () => aviso), unconfirmReminder: vi.fn(async () => aviso), deleteReminder: vi.fn(async () => {}),
  };
  await mostrar(<RemindersView controller={control} petsController={controlador({ pets: [propia, familiar] })} />);
  const usuario = userEvent.setup();
  await usuario.click(screen.getAllByRole("button", { name: "Crear recordatorio" })[0]!);
  await usuario.selectOptions(screen.getByLabelText("Mascota"), ID_OTRA);
  fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Vacuna de Luna compartida" } });
  fireEvent.change(screen.getByLabelText("Fecha"), { target: { value: "2026-12-06" } });
  fireEvent.change(screen.getByLabelText("Hora"), { target: { value: "17:00" } });
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja([vinculo({ perfil: "Cuidador" })]));
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(screen.getByRole("dialog")).toBeDefined();
  expect(screen.getByLabelText("Mascota").querySelector("option:checked")?.getAttribute("value")).toBe(ID_OTRA);
  expect((screen.getByLabelText("Título") as HTMLInputElement).value).toBe("Vacuna de Luna compartida");
  expect((within(screen.getByRole("dialog")).getByRole("button", { name: "Crear recordatorio" }) as HTMLButtonElement).disabled).toBe(true);
  await usuario.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Crear recordatorio" }));
  expect(control.createReminder).not.toHaveBeenCalled();
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja([vinculo()]));
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(screen.getByLabelText("Mascota").querySelector("option:checked")?.getAttribute("value")).toBe(ID_OTRA);
  expect((within(screen.getByRole("dialog")).getByRole("button", { name: "Crear recordatorio" }) as HTMLButtonElement).disabled).toBe(false);
});
it("una respuesta tardía de una foto cerrada no sustituye la segunda foto elegida", async () => {
  const a: Photo = { ...foto, idFoto: "foto-a", urlArchivo: "https://imagenes.test/a.png" };
  const b: Photo = { ...foto, idFoto: "foto-b", urlArchivo: "https://imagenes.test/b.png" };
  const pendienteA = diferida<Photo>(); const pendienteB = diferida<Photo>();
  vi.mocked(listPhotosByAlbum).mockResolvedValue([a,b]);
  vi.mocked(getPhoto).mockImplementation((id) => id === a.idFoto ? pendienteA.promesa : pendienteB.promesa);
  const recuerdo = { ...album, mascotaId: ID_MASCOTA };
  const control: AlbumsController = {
    albums: [recuerdo], status: "success", error: null, reload: vi.fn(async () => {}), getAlbum: vi.fn(async () => recuerdo),
    createAlbum: vi.fn(async () => recuerdo), updateAlbum: vi.fn(async () => recuerdo), deleteAlbum: vi.fn(async () => {}), changePhotoCount: vi.fn(),
  };
  await mostrar(<AlbumDetailView id={recuerdo.idAlbum} controller={control} pets={[propia]} />);
  const usuario = userEvent.setup();
  await waitFor(() => expect(screen.getAllByRole("button", { name: "Ver detalle de la foto" })).toHaveLength(2));
  await usuario.click(screen.getAllByRole("button", { name: "Ver detalle de la foto" })[0]!);
  await usuario.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cerrar" }));
  await usuario.click(screen.getAllByRole("button", { name: "Ver detalle de la foto" })[1]!);
  await act(async () => pendienteB.resolver(b));
  expect(within(screen.getByRole("dialog")).getByRole("link").getAttribute("href")).toBe(b.urlArchivo);
  await act(async () => pendienteA.resolver(a));
  const url = within(screen.getByRole("dialog")).getByRole("link").getAttribute("href");
  expect(url).toBe(b.urlArchivo);
});

it("cerrar el visor cancela su GET y no lo reabre aunque el transporte ignore abort", async () => {
  const pendiente = diferida<Photo>();
  vi.mocked(listPhotosByAlbum).mockResolvedValue([foto]); vi.mocked(getPhoto).mockReturnValue(pendiente.promesa);
  const recuerdo = { ...album, mascotaId: ID_MASCOTA };
  const control: AlbumsController = { albums: [recuerdo], status: "success", error: null, reload: vi.fn(async () => {}),
    getAlbum: vi.fn(async () => recuerdo), createAlbum: vi.fn(async () => recuerdo), updateAlbum: vi.fn(async () => recuerdo), deleteAlbum: vi.fn(async () => {}), changePhotoCount: vi.fn() };
  await mostrar(<AlbumDetailView id={recuerdo.idAlbum} controller={control} pets={[propia]} />);
  await userEvent.click(await screen.findByRole("button", { name: "Ver detalle de la foto" }));
  const signal = vi.mocked(getPhoto).mock.calls[0]![1]!;
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cerrar" }));
  expect(signal.aborted).toBe(true);
  await act(async () => pendiente.resolver(foto));
  expect(screen.queryByRole("dialog")).toBeNull();
});
