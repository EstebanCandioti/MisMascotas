import type { AnchorHTMLAttributes } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { AlbumsView } from "@/components/screens/albums-view";
import { AlbumDetailView } from "@/components/screens/album-detail-view";
import { AlbumsProvider } from "@/features/albums/albums-context";
import { useAlbums } from "@/features/albums/use-albums";
import * as api from "@/features/albums/api";
import { CuidadoCompartidoProvider } from "@/features/cuidado-compartido/cuidado-compartido-context";
import { consultarCuidadoCompartido } from "@/features/cuidado-compartido/api";
import { PetsProvider } from "@/features/pets/pets-context";
import * as fotos from "@/features/photos/api";
import { ApiError } from "@/lib/api/api-error";
import type { Album } from "@/features/albums/types";
import { album, foto } from "../compartido/datos";
import { controlador, diferida } from "../mascotas/datos";
import { bandeja, USUARIO, vinculo } from "../permisos/datos";
const sesion = vi.hoisted(() => ({ premium: true }));
vi.mock("@/features/auth/auth-context", () => ({ useAuth: () => ({ user: { idUsuario: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", esPremium: sesion.premium } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), back: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({ default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} /> }));
vi.mock("@/features/cuidado-compartido/api", () => ({ consultarCuidadoCompartido: vi.fn() }));
vi.mock("@/features/albums/api", () => ({ listAlbums: vi.fn(), getAlbum: vi.fn(), createAlbum: vi.fn(), updateAlbum: vi.fn(), deleteAlbum: vi.fn() }));
vi.mock("@/features/photos/api", () => ({ listPhotosByAlbum: vi.fn(), getPhoto: vi.fn() }));
const recuerdo: Album = { ...album, mascotas: [
  { mascotaId: "perro", nombreMascota: "Toby", mascotaEliminada: false },
  { mascotaId: "gato", nombreMascota: "Luna", mascotaEliminada: true },
] };
beforeEach(() => {
  sesion.premium = true;
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja());
  vi.mocked(api.listAlbums).mockReset().mockResolvedValue([recuerdo]);
  vi.mocked(api.getAlbum).mockReset().mockResolvedValue(recuerdo);
  vi.mocked(fotos.listPhotosByAlbum).mockReset().mockResolvedValue([foto]);
  vi.mocked(fotos.getPhoto).mockResolvedValue(foto);
});
function Aplicacion({ id }: { id?: string }) {
  const control = useAlbums(true);
  return <PetsProvider value={controlador()}><AlbumsProvider value={control}>
    {id ? <AlbumDetailView id={id} controller={control} /> : <AlbumsView />}
  </AlbumsProvider></PetsProvider>;
}
function preparar(id?: string) {
  return render(<CuidadoCompartidoProvider usuarioId={USUARIO} ruta="/albumes"><Aplicacion {...(id ? { id } : {})} /></CuidadoCompartidoProvider>);
}
it("ALB-R01: descubre recuerdos con cero mascotas activas y los filtra por cualquiera de las dos", async () => {
  preparar();
  const enlace = await screen.findByRole("link", { name: /Recuerdos 🐾/ });
  expect(enlace.getAttribute("href")).toBe(`/albumes/${album.idAlbum}`);
  expect(screen.getByText("Toby, Luna · Recuerdos")).toBeDefined();
  const filtro = screen.getByLabelText("Mostrar álbumes de");
  for (const id of ["perro", "gato", ""]) {
    await userEvent.selectOptions(filtro, id);
    expect(screen.getAllByRole("link", { name: /Recuerdos 🐾/ })).toHaveLength(1);
  }
  expect(screen.queryByRole("button", { name: "Crear álbum" })).toBeNull();
  expect(screen.queryByText("Primero agregá una mascota")).toBeNull();
});
it("ALB-R02: un montaje nuevo descubre los mismos recuerdos sin IDs persistidos", async () => {
  const primera = preparar();
  await screen.findByRole("link", { name: /Recuerdos 🐾/ });
  primera.unmount();
  preparar();
  await screen.findByRole("link", { name: /Recuerdos 🐾/ });
  expect(api.listAlbums).toHaveBeenCalledTimes(2);
});
it.each([true, false])("ALB-R03: dueño Premium=%s abre detalle eliminado sin consultar la ficha", async (premium) => {
  sesion.premium = premium;
  preparar(album.idAlbum);
  await screen.findByText("Toby, Luna · Recuerdos");
  expect(await screen.findByRole("button", { name: "Ver detalle de la foto" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Eliminar álbum" })).toBeDefined();
  expect(screen.queryAllByRole("button", { name: "Editar álbum" })).toHaveLength(premium ? 2 : 0);
  expect(screen.queryAllByRole("button", { name: "Agregar foto" })).toHaveLength(premium ? 1 : 0);
  if (premium) {
    await userEvent.click(screen.getAllByRole("button", { name: "Editar álbum" })[0]!);
    expect(screen.getByRole("dialog")).toBeDefined();
    expect(screen.getByText("Luna · Recuerdos")).toBeDefined();
  }
});
it.each(["Familia", "Cuidador"] as const)("ALB-R04: %s consulta recuerdos y pierde acceso al revocar", async (perfil) => {
  const ajeno = { ...recuerdo, propietarioId: "otro" };
  vi.mocked(api.listAlbums).mockResolvedValue([ajeno]);
  vi.mocked(api.getAlbum).mockResolvedValue(ajeno);
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja([vinculo({ perfil })]));
  preparar(album.idAlbum);
  await screen.findByRole("button", { name: "Ver detalle de la foto" });
  expect(screen.queryByRole("button", { name: "Eliminar álbum" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Agregar foto" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Ver detalle de la foto" }));
  expect(screen.getByRole("dialog")).toBeDefined();
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja());
  act(() => window.dispatchEvent(new Event("focus")));
  await screen.findByText("Acceso no disponible");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("button", { name: "Ver detalle de la foto" })).toBeNull();
});
it.each([403, 404])("ALB-R05: rechazo %s del detalle prevalece sobre fotos concurrentes exitosas", async (status) => {
  vi.mocked(api.getAlbum).mockRejectedValue(new ApiError("Álbum no disponible", { status, kind: "backend" }));
  preparar(album.idAlbum);
  await screen.findByText("No pudimos cargar el álbum");
  expect(screen.queryByRole("button", { name: "Ver detalle de la foto" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Eliminar álbum" })).toBeNull();
});
it("ALB-R06: cambiar de álbum descarta la respuesta lenta del anterior", async () => {
  const pendiente = diferida<Album>();
  vi.mocked(api.getAlbum).mockReturnValueOnce(pendiente.promesa).mockResolvedValue({ ...recuerdo, idAlbum: "b", nombre: "Otro álbum" });
  const vista = preparar("a");
  await waitFor(() => expect(api.getAlbum).toHaveBeenCalledWith("a", expect.any(AbortSignal)));
  const signal = vi.mocked(api.getAlbum).mock.calls[0]?.[1];
  vista.rerender(<CuidadoCompartidoProvider usuarioId={USUARIO} ruta="/albumes"><Aplicacion id="b" /></CuidadoCompartidoProvider>);
  await screen.findByRole("heading", { name: "Otro álbum" });
  expect(signal?.aborted).toBe(true);
  await act(async () => pendiente.resolver({ ...recuerdo, idAlbum: "a", nombre: "Álbum anterior" }));
  expect(screen.getByRole("heading", { name: "Otro álbum" })).toBeDefined();
  expect(screen.queryByRole("heading", { name: "Álbum anterior" })).toBeNull();
});
