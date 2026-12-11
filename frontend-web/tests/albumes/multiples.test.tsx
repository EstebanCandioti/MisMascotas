import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { AlbumFormDialog } from "@/features/albums/album-form-dialog";
import { useAlbums } from "@/features/albums/use-albums";
import * as api from "@/features/albums/api";
import { album, mascota } from "../compartido/datos";
import { diferida } from "../mascotas/datos";
vi.mock("@/features/albums/api", () => ({ listAlbums: vi.fn(), getAlbum: vi.fn(), createAlbum: vi.fn(), updateAlbum: vi.fn(), deleteAlbum: vi.fn() }));
const luna = mascota();
const toby = mascota({ idMascota: "22222222-2222-4222-8222-222222222222", nombre: "Toby" });
beforeEach(() => { vi.mocked(api.listAlbums).mockReset().mockResolvedValue([album]); });
const completar = () => fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Juntos 🐾" } });
it("ALB-M01: selecciona dos mascotas propias en el formulario y conserva ambas al reintentar", async () => {
  const guardar = vi.fn().mockRejectedValueOnce(new Error("No se guardó")).mockResolvedValue(undefined);
  render(<AlbumFormDialog pets={[luna, toby]} onSave={guardar} onClose={vi.fn()} />);
  completar();
  await userEvent.click(screen.getByRole("checkbox", { name: "Toby" }));
  await userEvent.click(screen.getByRole("button", { name: "Crear álbum" }));
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", "No se guardó");
  for (const entrada of screen.getAllByRole("checkbox")) expect((entrada as HTMLInputElement).checked).toBe(true);
  await userEvent.click(screen.getByRole("button", { name: "Crear álbum" }));
  expect(guardar).toHaveBeenCalledTimes(2);
  expect(guardar.mock.calls[0]?.[0]).toEqual({ nombre: "Juntos 🐾", descripcion: null, mascotaIds: [luna.idMascota, toby.idMascota] });
  expect(guardar.mock.calls[1]?.[0]).toEqual(guardar.mock.calls[0]?.[0]);
});
it("ALB-M02: exige al menos una mascota y permite corregir desde las casillas", async () => {
  const guardar = vi.fn();
  render(<AlbumFormDialog pets={[luna, toby]} onSave={guardar} onClose={vi.fn()} />);
  completar();
  await userEvent.click(screen.getByRole("checkbox", { name: "Luna" }));
  await userEvent.click(screen.getByRole("button", { name: "Crear álbum" }));
  expect(guardar).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toContain("mascota");
  await userEvent.click(screen.getByRole("checkbox", { name: "Toby" }));
  await userEvent.click(screen.getByRole("button", { name: "Crear álbum" }));
  expect(guardar).toHaveBeenCalledWith(expect.objectContaining({ mascotaIds: [toby.idMascota] }));
});
it("ALB-M03: editar recuerdos conserva las dos asociaciones sin depender de mascotas activas", async () => {
  const guardar = vi.fn();
  const recuerdo = { ...album, mascotas: [{ mascotaId: luna.idMascota, nombreMascota: "Luna", mascotaEliminada: true }, { mascotaId: toby.idMascota, nombreMascota: "Toby", mascotaEliminada: false }] };
  render(<AlbumFormDialog pets={[]} album={recuerdo} onSave={guardar} onClose={vi.fn()} />);
  expect(screen.getByText("Luna · Recuerdos")).toBeDefined();
  expect(screen.queryByRole("checkbox")).toBeNull();
  completar();
  await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
  expect(guardar).toHaveBeenCalledWith(expect.objectContaining({ mascotaIds: [luna.idMascota, toby.idMascota] }));
});
it("ALB-M04: evita duplicar el alta mientras responde el servidor", async () => {
  const pendiente = diferida<void>();
  const guardar = vi.fn(() => pendiente.promesa);
  render(<AlbumFormDialog pets={[luna]} onSave={guardar} onClose={vi.fn()} />);
  completar();
  await userEvent.dblClick(screen.getByRole("button", { name: "Crear álbum" }));
  expect(guardar).toHaveBeenCalledOnce();
  expect((within(screen.getByRole("dialog")).getByRole("button", { name: "Guardando…" }) as HTMLButtonElement).disabled).toBe(true);
  await act(async () => pendiente.resolver());
});
it("ALB-M05: el listado global funciona sin mascotas activas y conserva el orden del servidor", async () => {
  const recuerdos = [{ ...album, idAlbum: "segundo", mascotas: [{ ...album.mascotas[0]!, mascotaEliminada: true }] }, album];
  vi.mocked(api.listAlbums).mockResolvedValue(recuerdos);
  const { result } = renderHook(() => useAlbums(true));
  await waitFor(() => expect(result.current.status).toBe("success"));
  expect(result.current.albums).toEqual(recuerdos);
  expect(api.listAlbums).toHaveBeenCalledOnce();
});
it("ALB-M06: foco y visibilidad comparten la misma consulta en curso", async () => {
  const pendiente = diferida<typeof album[]>();
  vi.mocked(api.listAlbums).mockReturnValue(pendiente.promesa);
  const { result } = renderHook(() => useAlbums(true));
  await waitFor(() => expect(api.listAlbums).toHaveBeenCalledOnce());
  act(() => { window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange")); });
  expect(api.listAlbums).toHaveBeenCalledOnce();
  await act(async () => pendiente.resolver([album]));
  expect(result.current.status).toBe("success");
});
it("ALB-M07: una respuesta anterior a la revocación no restaura recuerdos retirados", async () => {
  const antigua = diferida<typeof album[]>();
  vi.mocked(api.listAlbums).mockReturnValueOnce(antigua.promesa).mockResolvedValue([]);
  const { result, rerender } = renderHook(({ clave }) => useAlbums(true, clave), { initialProps: { clave: "vínculo vigente" } });
  await waitFor(() => expect(api.listAlbums).toHaveBeenCalledOnce());
  const signal = vi.mocked(api.listAlbums).mock.calls[0]?.[0];
  rerender({ clave: "vínculo revocado" });
  await waitFor(() => expect(result.current.status).toBe("success"));
  expect(signal?.aborted).toBe(true);
  await act(async () => antigua.resolver([album]));
  expect(result.current.albums).toEqual([]);
});
it("ALB-M08: un alta confirmada no se anuncia fallida si falla la recarga", async () => {
  vi.mocked(api.createAlbum).mockResolvedValue(album);
  const { result } = renderHook(() => useAlbums(true));
  await waitFor(() => expect(result.current.status).toBe("success"));
  vi.mocked(api.listAlbums).mockRejectedValueOnce(new Error("Sin conexión"));
  await act(async () => { await expect(result.current.createAlbum({ nombre: album.nombre, descripcion: null, mascotaIds: [luna.idMascota] })).resolves.toEqual(album); });
  expect(api.createAlbum).toHaveBeenCalledOnce();
  expect(result.current.status).toBe("error");
  expect(result.current.albums.some((a) => a.idAlbum === album.idAlbum)).toBe(true);
});

it("ALB-M09: perder una mascota conserva la selección y permite retirarla explícitamente", async () => {
  const guardar = vi.fn();
  const vista = render(<AlbumFormDialog pets={[luna, toby]} onSave={guardar} onClose={vi.fn()} />);
  completar();
  vista.rerender(<AlbumFormDialog pets={[toby]} onSave={guardar} onClose={vi.fn()} />);
  await userEvent.click(screen.getByRole("button", { name: "Crear álbum" }));
  expect(guardar).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("checkbox", { name: "Luna · No disponible" }));
  await userEvent.click(screen.getByRole("checkbox", { name: "Toby" }));
  await userEvent.click(screen.getByRole("button", { name: "Crear álbum" }));
  expect(guardar).toHaveBeenCalledWith(expect.objectContaining({ mascotaIds: [toby.idMascota] }));
});
it("ALB-M10: una lectura previa a la eliminación no vuelve a insertar el álbum", async () => {
  const pendiente = diferida<typeof album[]>();
  vi.mocked(api.deleteAlbum).mockResolvedValue(undefined);
  const { result } = renderHook(() => useAlbums(true));
  await waitFor(() => expect(result.current.status).toBe("success"));
  vi.mocked(api.listAlbums).mockReturnValueOnce(pendiente.promesa).mockResolvedValue([]);
  let lectura!: Promise<void>;
  act(() => { lectura = result.current.reload(); });
  const signal = vi.mocked(api.listAlbums).mock.calls[1]?.[0];
  await act(async () => result.current.deleteAlbum(album.idAlbum));
  expect(result.current.albums).toEqual([]);
  expect(signal?.aborted).toBe(true);
  await act(async () => { pendiente.resolver([album]); await lectura; });
  expect(result.current.albums).toEqual([]);
});

it("ALB-M11: dos mascotas homónimas tienen etiquetas distintas y conservan sus UUID", async () => {
  const guardar = vi.fn();
  render(<AlbumFormDialog pets={[luna, { ...toby, nombre: luna.nombre }]} onSave={guardar} onClose={vi.fn()} />);
  completar();
  const segunda = screen.getByRole("checkbox", { name: `Luna (${toby.idMascota})` });
  expect(screen.getByRole("checkbox", { name: `Luna (${luna.idMascota})` })).toBeDefined();
  await userEvent.click(segunda);
  await userEvent.click(screen.getByRole("button", { name: "Crear álbum" }));
  expect(guardar).toHaveBeenCalledWith(expect.objectContaining({ mascotaIds: [luna.idMascota, toby.idMascota] }));
});
