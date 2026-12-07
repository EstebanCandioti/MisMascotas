import { waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { descargarHistorialClinico } from "@/features/clinical-events/descargar-historial";
import { exportarHistorialClinico } from "@/features/clinical-events/api";
import { diferida, ID_MASCOTA } from "../mascotas/datos";
vi.mock("@/features/clinical-events/api", () => ({ exportarHistorialClinico: vi.fn() }));
const crear = vi.fn(() => "blob:historial-ficticio"); const revocar = vi.fn();
beforeEach(() => {
  crear.mockClear(); revocar.mockClear(); vi.mocked(exportarHistorialClinico).mockReset();
  vi.stubGlobal("URL", class extends URL { static createObjectURL = crear; static revokeObjectURL = revocar; });
});

it("entrega el Blob con nombre PDF y libera el enlace y la URL temporal", async () => {
  const documento = new Blob(["%PDF-1.7"], { type: "application/pdf" });
  vi.mocked(exportarHistorialClinico).mockResolvedValue(documento);
  let enlace: HTMLAnchorElement | undefined;
  const clic = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { enlace = this; });
  const consulta = new AbortController(); await descargarHistorialClinico(ID_MASCOTA, "Luna", consulta.signal);
  expect(exportarHistorialClinico).toHaveBeenCalledExactlyOnceWith(ID_MASCOTA, consulta.signal);
  expect(crear).toHaveBeenCalledExactlyOnceWith(documento); expect(clic).toHaveBeenCalledOnce();
  expect(enlace?.download).toBe("historial-clinico-Luna.pdf"); expect(enlace?.href).toBe("blob:historial-ficticio");
  expect(enlace?.isConnected).toBe(false); await waitFor(() => expect(revocar).toHaveBeenCalledExactlyOnceWith("blob:historial-ficticio"));
});

it("un error no crea ningún archivo ni URL temporal", async () => {
  vi.mocked(exportarHistorialClinico).mockRejectedValue(new Error("Sin registros"));
  const clic = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  await expect(descargarHistorialClinico(ID_MASCOTA, "Luna", new AbortController().signal)).rejects.toThrow("Sin registros");
  expect(crear).not.toHaveBeenCalled(); expect(clic).not.toHaveBeenCalled();
});

it("cancelar descarta un Blob tardío aunque el transporte ignore la señal", async () => {
  const pendiente = diferida<Blob>(); vi.mocked(exportarHistorialClinico).mockReturnValue(pendiente.promesa);
  const consulta = new AbortController(); const tarea = descargarHistorialClinico(ID_MASCOTA, "Luna", consulta.signal);
  const rechazo = expect(tarea).rejects.toMatchObject({ name: "AbortError" });
  consulta.abort(); pendiente.resolver(new Blob(["%PDF"])); await rechazo; expect(crear).not.toHaveBeenCalled();
});

it.each([
  ["  Ámbar   López 🐾  ", "Ámbar López 🐾"],
  ['Luna/sol\\estrella:*?"<>|', "Luna-sol-estrella-------"],
  ["Luna\n\t", "Luna"],
  ["Luna...  ", "Luna"],
  ["   ", "mascota"],
  ["A".repeat(150), "A".repeat(100)],
])("usa un nombre de archivo legible y válido para %j", async (nombre, esperado) => {
  vi.mocked(exportarHistorialClinico).mockResolvedValue(new Blob(["%PDF"]));
  let archivo = "";
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { archivo = this.download; });
  await descargarHistorialClinico(ID_MASCOTA, nombre, new AbortController().signal);
  expect(archivo).toBe(`historial-clinico-${esperado}.pdf`);
  expect(archivo).not.toContain(ID_MASCOTA);
  await waitFor(() => expect(revocar).toHaveBeenCalledOnce());
});
