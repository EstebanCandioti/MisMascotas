import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/features/pets/api";
import { usePets } from "@/features/pets/use-pets";
import { ApiError } from "@/lib/api/api-error";
import { diferida, ID_MASCOTA, ID_OTRA, mascota, solicitud } from "./datos";
import type { Pet } from "@/features/pets/types";

vi.mock("@/features/pets/api", () => ({
  listPets: vi.fn(), getPet: vi.fn(), createPet: vi.fn(), updatePet: vi.fn(), deletePet: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(api.listPets).mockReset().mockResolvedValue([]);
  vi.mocked(api.getPet).mockReset().mockResolvedValue(mascota());
  vi.mocked(api.createPet).mockReset().mockResolvedValue(mascota());
  vi.mocked(api.updatePet).mockReset().mockResolvedValue(mascota());
  vi.mocked(api.deletePet).mockReset().mockResolvedValue(undefined);
});

describe("Estado del módulo: datos, errores y concurrencia", () => {
  it("deshabilitado no consulta mascotas", async () => {
    const { result } = renderHook(() => usePets(false));
    await act(async () => {});
    expect(api.listPets).not.toHaveBeenCalled();
    expect(result.current.pets).toEqual([]);
    expect(result.current.status).toBe("idle");
  });

  it("carga una lista vacía como éxito, no como error", async () => {
    const { result } = renderHook(() => usePets(true));
    await waitFor(() => expect(result.current.status).toBe("success"));
    expect(result.current.pets).toEqual([]);
  });

  it("error del servidor permite una recarga posterior sin conservar el error", async () => {
    vi.mocked(api.listPets).mockRejectedValueOnce(new ApiError("Sin permisos", { kind: "backend", status: 403 })).mockResolvedValueOnce([mascota()]);
    const { result } = renderHook(() => usePets(true));
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error?.status).toBe(403);
    await act(async () => result.current.reload());
    expect(result.current.status).toBe("success");
    expect(result.current.error).toBeNull();
    expect(result.current.pets).toEqual([mascota()]);
  });

  it("actualiza únicamente el ID elegido aunque existan nombres iguales", async () => {
    vi.mocked(api.listPets).mockResolvedValue([mascota(), mascota({ idMascota: ID_OTRA })]);
    vi.mocked(api.updatePet).mockResolvedValue(mascota({ idMascota: ID_OTRA, nombre: "Nala" }));
    const { result } = renderHook(() => usePets(true));
    await waitFor(() => expect(result.current.status).toBe("success"));
    await act(async () => result.current.updatePet(ID_OTRA, solicitud({ nombre: "Nala" })));
    expect(result.current.pets.map((p) => [p.idMascota, p.nombre])).toEqual([[ID_MASCOTA, "Luna"], [ID_OTRA, "Nala"]]);
    expect(api.updatePet).toHaveBeenCalledWith(ID_OTRA, solicitud({ nombre: "Nala" }));
  });

  it("elimina solo después de confirmar éxito del servidor", async () => {
    vi.mocked(api.listPets).mockResolvedValue([mascota(), mascota({ idMascota: ID_OTRA })]);
    const pendiente = diferida<void>();
    vi.mocked(api.deletePet).mockReturnValue(pendiente.promesa);
    const { result } = renderHook(() => usePets(true));
    await waitFor(() => expect(result.current.status).toBe("success"));
    let eliminacion: Promise<void>;
    act(() => { eliminacion = result.current.deletePet(ID_MASCOTA); });
    expect(result.current.pets).toHaveLength(2);
    await act(async () => { pendiente.resolver(undefined); await eliminacion; });
    expect(result.current.pets.map((p) => p.idMascota)).toEqual([ID_OTRA]);
  });

  it("un DELETE rechazado conserva los datos y propaga el error", async () => {
    vi.mocked(api.listPets).mockResolvedValue([mascota()]);
    vi.mocked(api.deletePet).mockRejectedValue(new Error("El servidor rechazó la eliminación"));
    const { result } = renderHook(() => usePets(true));
    await waitFor(() => expect(result.current.status).toBe("success"));
    await act(async () => { await expect(result.current.deletePet(ID_MASCOTA)).rejects.toThrow("rechazó"); });
    expect(result.current.pets).toEqual([mascota()]);
  });

  it("al deshabilitar limpia datos y una lectura pendiente no los restaura", async () => {
    const pendiente = diferida<Pet[]>();
    vi.mocked(api.listPets).mockReturnValue(pendiente.promesa);
    const { result, rerender } = renderHook(({ habilitado }) => usePets(habilitado), { initialProps: { habilitado: true } });
    await waitFor(() => expect(api.listPets).toHaveBeenCalledOnce());
    rerender({ habilitado: false });
    await act(async () => pendiente.resolver([mascota()]));
    expect(result.current.pets).toEqual([]);
    expect(result.current.status).toBe("idle");
  });

  describe("Recarga única", () => {
    it("recargas simultáneas comparten promesa y una sola consulta", async () => {
      const pendiente = diferida<Pet[]>();
      const { result } = renderHook(() => usePets(true));
      await waitFor(() => expect(result.current.status).toBe("success"));
      vi.mocked(api.listPets).mockClear().mockReturnValueOnce(pendiente.promesa);
      let primera!: Promise<void>;
      let segunda!: Promise<void>;
      await act(async () => {
        primera = result.current.reload();
        segunda = result.current.reload();
        await Promise.resolve();
      });
      expect(api.listPets).toHaveBeenCalledOnce();
      expect(segunda).toBe(primera);
      expect(result.current.status).toBe("loading");
      await act(async () => { pendiente.resolver([mascota({ nombre: "Actual" })]); await primera; });
      expect(result.current.pets).toEqual([mascota({ nombre: "Actual" })]);
      expect(result.current.status).toBe("success");
    });

    it("permite una nueva recarga después de completar la anterior", async () => {
      const { result } = renderHook(() => usePets(true));
      await waitFor(() => expect(result.current.status).toBe("success"));
      vi.mocked(api.listPets).mockClear()
        .mockResolvedValueOnce([mascota({ nombre: "Primera" })])
        .mockResolvedValueOnce([mascota({ nombre: "Segunda" })]);
      await act(async () => result.current.reload());
      expect(result.current.pets[0]?.nombre).toBe("Primera");
      await act(async () => result.current.reload());
      expect(api.listPets).toHaveBeenCalledTimes(2);
      expect(result.current.pets[0]?.nombre).toBe("Segunda");
    });

    it.each(["asíncrono", "síncrono"] as const)("libera el bloqueo tras un error %s y permite reintentar", async (tipo) => {
      const { result } = renderHook(() => usePets(true));
      await waitFor(() => expect(result.current.status).toBe("success"));
      const fallo = new Error("Carga rechazada");
      const consulta = vi.mocked(api.listPets).mockClear();
      if (tipo === "síncrono") consulta.mockImplementationOnce(() => { throw fallo; });
      else consulta.mockRejectedValueOnce(fallo);
      consulta.mockResolvedValueOnce([mascota()]);
      await act(async () => result.current.reload());
      expect(result.current.status).toBe("error");
      expect(result.current.error?.message).toBe("Carga rechazada");
      await act(async () => result.current.reload());
      expect(consulta).toHaveBeenCalledTimes(2);
      expect(result.current.status).toBe("success");
      expect(result.current.error).toBeNull();
    });

    it("un ciclo nuevo no recibe datos ni bloqueos del ciclo anterior", async () => {
      const anterior = diferida<Pet[]>();
      const actual = diferida<Pet[]>();
      vi.mocked(api.listPets).mockReturnValueOnce(anterior.promesa).mockReturnValueOnce(actual.promesa);
      const { result, rerender } = renderHook(({ habilitado }) => usePets(habilitado), { initialProps: { habilitado: true } });
      await waitFor(() => expect(api.listPets).toHaveBeenCalledTimes(1));
      rerender({ habilitado: false });
      await waitFor(() => expect(result.current.status).toBe("idle"));
      rerender({ habilitado: true });
      await waitFor(() => expect(api.listPets).toHaveBeenCalledTimes(2));
      await act(async () => anterior.resolver([mascota({ nombre: "Anterior" })]));
      expect(result.current.pets).toEqual([]);
      expect(result.current.status).toBe("loading");
      let compartida!: Promise<void>;
      await act(async () => { compartida = result.current.reload(); await Promise.resolve(); });
      expect(api.listPets).toHaveBeenCalledTimes(2);
      await act(async () => { actual.resolver([mascota({ nombre: "Vigente" })]); await compartida; });
      expect(result.current.pets).toEqual([mascota({ nombre: "Vigente" })]);
    });
  });

  // Post-MVP, por decisión de Esteban: la app usa usePets(true) y desmonta el árbol al salir.
  // Reactivar si se incorpora la deshabilitación de una instancia que permanezca montada.
  it.skip("un alta pendiente no repuebla la lista después de deshabilitar el módulo", async () => {
    const pendiente = diferida<Pet>();
    vi.mocked(api.createPet).mockReturnValue(pendiente.promesa);
    const { result, rerender } = renderHook(({ habilitado }) => usePets(habilitado), { initialProps: { habilitado: true } });
    await waitFor(() => expect(result.current.status).toBe("success"));
    let creacion: Promise<Pet>;
    act(() => { creacion = result.current.createPet(solicitud()); });
    rerender({ habilitado: false });
    await act(async () => { pendiente.resolver(mascota()); await creacion; });
    expect(result.current.pets).toEqual([]);
    expect(result.current.status).toBe("idle");
  });
});


describe("Estado confirmado de imagen de mascotas", () => {
  it("la imagen cambia por ID usando la respuesta, aunque haya nombres iguales", async () => {
    const original = mascota({ avatarId: "gato-gris" });
    const otra = mascota({ idMascota: ID_OTRA, avatarId: "perro-miel" });
    vi.mocked(api.listPets).mockResolvedValue([original, otra]);
    const confirmado = mascota({ idMascota: ID_OTRA, nombre: "Confirmado por servidor", fotoPerfil: "https://imagenes.test/a.png", avatarId: null });
    vi.mocked(api.updatePet).mockResolvedValue(confirmado);
    const { result } = renderHook(() => usePets(true));
    await waitFor(() => expect(result.current.status).toBe("success"));
    await act(async () => result.current.updatePet(ID_OTRA, solicitud({ cambioImagen: { tipo: "foto", url: confirmado.fotoPerfil! } })));
    expect(result.current.pets).toEqual([original, confirmado]);
  });
  it("un guardado pendiente o rechazado conserva la imagen confirmada anterior", async () => {
    const original = mascota({ avatarId: "gato-gris" });
    vi.mocked(api.listPets).mockResolvedValue([original]);
    const pendiente = diferida<Pet>(); vi.mocked(api.updatePet).mockReturnValue(pendiente.promesa);
    const { result } = renderHook(() => usePets(true));
    await waitFor(() => expect(result.current.status).toBe("success"));
    let guardado!: Promise<Pet>;
    act(() => { guardado = result.current.updatePet(ID_MASCOTA, solicitud({ cambioImagen: { tipo: "quitar" } })); });
    expect(result.current.pets).toEqual([original]);
    await act(async () => { pendiente.rechazar(new ApiError("No permitido", { kind: "backend", status: 403 })); await expect(guardado).rejects.toMatchObject({ status: 403 }); });
    expect(result.current.pets).toEqual([original]);
  });
  it("alta y recarga conservan la elección enviada por el servidor", async () => {
    const nueva = mascota({ avatarId: "gato-gris" }); vi.mocked(api.createPet).mockResolvedValue(nueva);
    const { result } = renderHook(() => usePets(true));
    await waitFor(() => expect(result.current.status).toBe("success"));
    await act(async () => result.current.createPet(solicitud({ cambioImagen: { tipo: "avatar", avatarId: "gato-gris" } })));
    expect(result.current.pets).toEqual([nueva]);
    vi.mocked(api.listPets).mockResolvedValue([nueva]);
    await act(async () => result.current.reload());
    expect(result.current.pets).toEqual([nueva]);
    expect(window.sessionStorage.length).toBe(0);
  });
});
