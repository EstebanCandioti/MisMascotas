import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { PetDeleteDialog } from "@/features/pets/pet-delete-dialog";
import { descargarHistorialClinico } from "@/features/clinical-events/descargar-historial";
import { ApiError } from "@/lib/api/api-error";
import { diferida, ID_MASCOTA, mascota } from "./datos";
vi.mock("@/features/clinical-events/descargar-historial", () => ({ descargarHistorialClinico: vi.fn(async () => {}) }));
beforeEach(() => vi.mocked(descargarHistorialClinico).mockReset().mockResolvedValue());
function abrir() {
  const eliminar = vi.fn(async () => {}); const cerrar = vi.fn(); const usuario = userEvent.setup();
  const vista = render(<PetDeleteDialog pet={mascota()} deleting={false} deleteError="" onClose={cerrar} onDelete={eliminar} />);
  return { eliminar, cerrar, usuario, vista };
}
const descarga = () => screen.getByRole("button", { name: "Descargar historial clínico" });
const confirmar = () => screen.getByRole("button", { name: "Eliminar" });

it("descargar no elimina ni cierra; una descarga terminada permite eliminar", async () => {
  const { eliminar, cerrar, usuario } = abrir();
  await usuario.click(descarga());
  expect(descargarHistorialClinico).toHaveBeenCalledExactlyOnceWith(ID_MASCOTA, "Luna", expect.any(AbortSignal));
  expect(eliminar).not.toHaveBeenCalled(); expect(cerrar).not.toHaveBeenCalled(); expect(screen.getByRole("alertdialog")).toBeDefined();
  await usuario.click(confirmar()); expect(eliminar).toHaveBeenCalledOnce();
});

it("mientras se genera el PDF impide duplicar la descarga y eliminar", async () => {
  const pendiente = diferida<void>(); vi.mocked(descargarHistorialClinico).mockReturnValue(pendiente.promesa);
  const { eliminar, usuario } = abrir(); await usuario.dblClick(descarga());
  expect(descargarHistorialClinico).toHaveBeenCalledOnce();
  expect((confirmar() as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Generando historial…" }) as HTMLButtonElement).disabled).toBe(true);
  await usuario.click(confirmar()); expect(eliminar).not.toHaveBeenCalled();
  await act(async () => pendiente.resolver()); expect((confirmar() as HTMLButtonElement).disabled).toBe(false);
});

it.each([[409,"HISTORIAL_SIN_REGISTROS"], [403,"ACCESO_DENEGADO"], [404,"RECURSO_NO_ENCONTRADO"], [500,"ERROR_INTERNO"]] as const)("error %s mantiene el diálogo y permite reintentar o eliminar sin PDF", async (status, code) => {
  vi.mocked(descargarHistorialClinico).mockRejectedValueOnce(new ApiError("No se puede exportar", { kind: "backend", status, code }));
  const { eliminar, cerrar, usuario } = abrir(); await usuario.click(descarga());
  expect(screen.getByRole("alert").textContent).toContain(status === 409 ? "no tiene eventos clínicos activos" : "No se puede exportar");
  expect(eliminar).not.toHaveBeenCalled(); expect(cerrar).not.toHaveBeenCalled();
  expect((descarga() as HTMLButtonElement).disabled).toBe(false); expect((confirmar() as HTMLButtonElement).disabled).toBe(false);
  await usuario.click(descarga()); expect(descargarHistorialClinico).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("alert")).toBeNull(); await usuario.click(confirmar()); expect(eliminar).toHaveBeenCalledOnce();
});

it("cancelar y desmontar abortan la exportación; una respuesta tardía no elimina", async () => {
  const pendiente = diferida<void>(); vi.mocked(descargarHistorialClinico).mockReturnValue(pendiente.promesa);
  const { eliminar, cerrar, usuario, vista } = abrir(); await usuario.click(descarga());
  const signal = vi.mocked(descargarHistorialClinico).mock.calls[0]![2];
  await usuario.click(screen.getByRole("button", { name: "Cancelar" })); expect(signal.aborted).toBe(true); expect(cerrar).toHaveBeenCalledOnce();
  vista.unmount(); await act(async () => pendiente.resolver()); expect(eliminar).not.toHaveBeenCalled();
});

it("desmontar por cambio de mascota cancela la consulta pendiente", async () => {
  const pendiente = diferida<void>(); vi.mocked(descargarHistorialClinico).mockReturnValue(pendiente.promesa);
  const { usuario, vista } = abrir(); await usuario.click(descarga()); const signal = vi.mocked(descargarHistorialClinico).mock.calls[0]![2];
  vista.unmount(); expect(signal.aborted).toBe(true); await act(async () => pendiente.resolver());
});

it("no permite descargar ni cancelar mientras se elimina", () => {
  render(<PetDeleteDialog pet={mascota()} deleting deleteError="" onClose={vi.fn()} onDelete={vi.fn()} />);
  expect((descarga() as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Cancelar" }) as HTMLButtonElement).disabled).toBe(true);
});

it("permite eliminar sin descargar después de un historial vacío", async () => {
  vi.mocked(descargarHistorialClinico).mockRejectedValueOnce(new ApiError("Sin registros", { kind: "backend", status: 409, code: "HISTORIAL_SIN_REGISTROS" }));
  const { eliminar, usuario } = abrir(); await usuario.click(descarga()); await usuario.click(confirmar());
  expect(eliminar).toHaveBeenCalledOnce(); expect(descargarHistorialClinico).toHaveBeenCalledOnce();
});
