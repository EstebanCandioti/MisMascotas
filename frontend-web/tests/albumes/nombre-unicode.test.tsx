import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAlbum, updateAlbum } from "@/features/albums/api";
import { AlbumFormDialog } from "@/features/albums/album-form-dialog";
import type { AlbumRequest } from "@/features/albums/types";
import { useAlbums } from "@/features/albums/use-albums";
import { controlador } from "../mascotas/datos";
import { configureApiAuth } from "@/lib/api/api-client";
import { album, mascota } from "../compartido/datos";
vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.prueba" }));
const sesion = { accessToken: "acceso-qa", refreshToken: "refresh-qa", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" };
let desconectar: () => void;
beforeEach(() => { desconectar = configureApiAuth({ getSession: () => sesion, refreshSession: vi.fn(async () => sesion), onSessionExpired: vi.fn() }); });
afterEach(() => desconectar());
const variantes = [{ etiqueta: "ASCII", caracter: "a" }, { etiqueta: "tildes", caracter: "á" }, { etiqueta: "emojis", caracter: "🐾" }];
// Se usan el formulario y el cliente API reales; solo se simula el servidor HTTP.
describe.each(["alta", "edición"] as const)("WEB-ALB-02 %s", (modo) => {
  function preparar() {
    const cerrar = vi.fn();
    const guardar = vi.fn(async (request: AlbumRequest) => {
      if (modo === "alta") await createAlbum(request.mascotaId, request);
      else await updateAlbum(album.idAlbum, request);
    });
    render(<AlbumFormDialog pets={[mascota()]} {...(modo === "edición" ? { album } : {})} onSave={guardar} onClose={cerrar} />);
    return { guardar, cerrar };
  }
  const nombre = (valor: string) => fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: valor } });
  const enviar = () => userEvent.click(screen.getByRole("button", { name: modo === "alta" ? "Crear álbum" : "Guardar cambios" }));
  it.each(variantes)("guarda 150 puntos de código de $etiqueta completos", async ({ caracter }) => {
    const { guardar } = preparar();
    const valor = caracter.repeat(150);
    const servidor = vi.fn<typeof fetch>(async () => Response.json({ ...album, nombre: valor }, { status: modo === "alta" ? 201 : 200 }));
    vi.stubGlobal("fetch", servidor);
    nombre(valor);
    expect(screen.getByLabelText("Nombre").hasAttribute("maxlength")).toBe(false);
    await enviar();
    const mascotaId = modo === "alta" ? mascota().idMascota : album.mascotaId;
    expect(guardar).toHaveBeenCalledExactlyOnceWith({ nombre: valor, descripcion: null, mascotaId });
    expect(servidor).toHaveBeenCalledTimes(1);
    const [url, opciones] = servidor.mock.calls[0]!;
    expect(url).toBe(modo === "alta" ? `https://api.prueba/mascotas/${mascotaId}/albumes` : `https://api.prueba/albumes/${album.idAlbum}`);
    expect(opciones?.method).toBe(modo === "alta" ? "POST" : "PUT");
    expect(JSON.parse(String(opciones?.body))).toEqual({ nombre: valor, descripcion: null, mascotaId });
    expect(new Headers(opciones?.headers).get("Authorization")).toBe("Bearer acceso-qa");
  });
  it.each(variantes)("rechaza 151 puntos de código de $etiqueta sin truncar y permite corregir", async ({ caracter }) => {
    const { guardar } = preparar();
    const servidor = vi.fn(async () => Response.json(album));
    vi.stubGlobal("fetch", servidor);
    nombre(caracter.repeat(151));
    await enviar();
    expect(guardar).not.toHaveBeenCalled();
    expect(servidor).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("150");
    expect((screen.getByLabelText("Nombre") as HTMLInputElement).value).toBe(caracter.repeat(151));
    nombre(caracter.repeat(150));
    await enviar();
    expect(guardar).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("cuenta la tilde descompuesta sin normalizar el texto", async () => {
    const { guardar } = preparar();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(album)));
    const valor = "a\u0301".repeat(75);
    nombre(valor); await enviar();
    expect(guardar.mock.calls[0]?.[0].nombre).toBe(valor);
    expect(Array.from(guardar.mock.calls[0]![0].nombre)).toHaveLength(150);
  });
  it("muestra mensaje JSON del 400, conserva el borrador y permite reintentar", async () => {
    const { guardar, cerrar } = preparar();
    const mensaje = "El nombre no cumple la validación del servidor";
    const servidor = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ codigo: "ERROR_VALIDACION", mensaje, timestamp: "2026-12-08T12:00:00Z" }, { status: 400 }))
      .mockResolvedValueOnce(Response.json(album));
    vi.stubGlobal("fetch", servidor);
    nombre("Nuevo nombre 🐾");
    fireEvent.change(screen.getByLabelText("Descripción"), { target: { value: "Descripción del borrador" } });
    await enviar();
    expect(screen.getByRole("alert").textContent).toBe(mensaje);
    expect((screen.getByLabelText("Nombre") as HTMLInputElement).value).toBe("Nuevo nombre 🐾");
    expect((screen.getByLabelText("Descripción") as HTMLTextAreaElement).value).toBe("Descripción del borrador");
    expect(cerrar).not.toHaveBeenCalled();
    await enviar();
    expect(guardar).toHaveBeenCalledTimes(2);
    expect(servidor.mock.calls[1]?.[1]?.body).toBe(servidor.mock.calls[0]?.[1]?.body);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

it.each(["alta", "edición"] as const)("WEB-ALB-02 %s: un 400 conserva la lista anterior", async (modo) => {
  const mascotas = controlador({ pets: [mascota()] });
  const servidor = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json([album]))
    .mockResolvedValueOnce(Response.json({ codigo: "ERROR_VALIDACION", mensaje: "Nombre rechazado", timestamp: "2026-12-08T12:00:00Z" }, { status: 400 }));
  vi.stubGlobal("fetch", servidor);
  const { result } = renderHook(() => useAlbums(true, mascotas));
  await waitFor(() => expect(result.current.status).toBe("success"));
  const listaAnterior = result.current.albums;
  const solicitud = { nombre: "Nuevo nombre", descripcion: "Nueva descripción", mascotaId: album.mascotaId };
  await act(async () => {
    await expect(modo === "alta" ? result.current.createAlbum(solicitud) : result.current.updateAlbum(album.idAlbum, solicitud))
      .rejects.toMatchObject({ status: 400, code: "ERROR_VALIDACION", message: "Nombre rechazado" });
  });
  expect(result.current.albums).toBe(listaAnterior);
  expect(result.current.albums).toEqual([album]);
});
