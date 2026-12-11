import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as api from "@/features/albums/api";
import { useAlbums } from "@/features/albums/use-albums";
import { ApiError } from "@/lib/api/api-error";
import { album, mascota } from "../compartido/datos";

vi.mock("@/features/albums/api", () => ({
  createAlbum: vi.fn(),
  deleteAlbum: vi.fn(),
  getAlbum: vi.fn(),
  listAlbums: vi.fn(),
  updateAlbum: vi.fn(),
}));

const pet = { ...mascota(), idMascota: album.mascotaId };
const request = { nombre: "Recuerdos nuevos", descripcion: null, mascotaIds: [pet.idMascota] };
const creada = { ...album, idAlbum: "album-nuevo", nombre: request.nombre };
const editada = { ...creada, nombre: "Recuerdos editados" };

beforeEach(() => {
  vi.mocked(api.createAlbum).mockReset().mockResolvedValue(creada);
  vi.mocked(api.deleteAlbum).mockReset().mockResolvedValue(undefined);
  vi.mocked(api.getAlbum).mockReset().mockResolvedValue(album);
  vi.mocked(api.listAlbums).mockReset().mockResolvedValue([album]);
  vi.mocked(api.updateAlbum).mockReset().mockResolvedValue(editada);
});

describe("useAlbums", () => {
  it("recarga desde el backend después de crear, editar y eliminar", async () => {
    vi.mocked(api.listAlbums)
      .mockResolvedValueOnce([album])
      .mockResolvedValueOnce([creada])
      .mockResolvedValueOnce([editada])
      .mockResolvedValueOnce([]);
    const { result } = renderHook(() => useAlbums(true));
    await waitFor(() => expect(api.listAlbums).toHaveBeenCalledOnce());

    await act(async () => { await result.current.createAlbum(request); });
    expect(result.current.albums).toEqual([creada]);

    await act(async () => { await result.current.updateAlbum(creada.idAlbum, request); });
    expect(result.current.albums).toEqual([editada]);

    await act(async () => { await result.current.deleteAlbum(editada.idAlbum); });
    expect(result.current.albums).toEqual([]);
    expect(api.listAlbums).toHaveBeenCalledTimes(4);
  });

  it.each(["crear", "editar", "eliminar"] as const)(
    "no altera el listado ni lo recarga si el servidor rechaza %s",
    async (operacion) => {
      const rechazo = new ApiError(
        operacion === "eliminar" ? "No tenés permiso para eliminar este álbum." : "Se requiere Premium vigente.",
        {
        kind: "backend",
        status: 403,
        code: operacion === "eliminar" ? "ACCESO_DENEGADO" : "PREMIUM_REQUERIDO",
      });
      if (operacion === "crear") vi.mocked(api.createAlbum).mockRejectedValueOnce(rechazo);
      if (operacion === "editar") vi.mocked(api.updateAlbum).mockRejectedValueOnce(rechazo);
      if (operacion === "eliminar") vi.mocked(api.deleteAlbum).mockRejectedValueOnce(rechazo);

      const { result } = renderHook(() => useAlbums(true));
      await waitFor(() => expect(api.listAlbums).toHaveBeenCalledOnce());

      await act(async () => {
        const accion = operacion === "crear"
          ? result.current.createAlbum(request)
          : operacion === "editar"
            ? result.current.updateAlbum(album.idAlbum, request)
            : result.current.deleteAlbum(album.idAlbum);
        await expect(accion).rejects.toBe(rechazo);
      });

      expect(result.current.albums).toEqual([album]);
      expect(api.listAlbums).toHaveBeenCalledOnce();
    },
  );
});
