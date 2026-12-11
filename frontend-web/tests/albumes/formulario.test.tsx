import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { AlbumFormDialog } from "@/features/albums/album-form-dialog";
import type { AlbumRequest } from "@/features/albums/types";
import { ApiError } from "@/lib/api/api-error";
import { album, mascota } from "../compartido/datos";

function preparar(edicion = false, mascotas = [mascota()]) {
  const guardar = vi.fn<(request: AlbumRequest) => Promise<void>>(async () => {});
  const cerrar = vi.fn();
  render(<AlbumFormDialog pets={mascotas} {...(edicion ? { album } : {})} onSave={guardar} onClose={cerrar} />);
  return { guardar, cerrar };
}
function nombre(valor: string) { fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: valor } }); }
async function enviar() { await userEvent.click(screen.getByRole("button", { name: /Crear álbum|Guardar cambios/ })); }

it("convierte descripción vacía a null y conserva mascota y Unicode", async () => {
  const { guardar } = preparar(); nombre("  Recuerdos 🐾  ");
  await enviar();
  expect(guardar).toHaveBeenCalledExactlyOnceWith({ nombre: "Recuerdos 🐾", descripcion: null, mascotaIds: [mascota().idMascota] });
});
it.each(["", "   "])("nombre vacío o espacios (%j) no guarda", async (valor) => {
  const { guardar } = preparar(); nombre(valor); await enviar(); expect(guardar).not.toHaveBeenCalled();
});
it("sin mascotas no inventa un identificador", async () => {
  const { guardar } = preparar(false, []); nombre("Recuerdos"); await enviar(); expect(guardar).not.toHaveBeenCalled();
});
it("rechaza 151 caracteres sin truncar el nombre ingresado", async () => {
  const { guardar } = preparar();
  await userEvent.type(screen.getByLabelText("Nombre"), "a".repeat(151));
  await enviar();
  expect(guardar).not.toHaveBeenCalled();
  expect((screen.getByLabelText("Nombre") as HTMLInputElement).value).toBe("a".repeat(151));
  expect(screen.getByRole("alert").textContent).toContain("150");
});
it("edición conserva las asociaciones sin ofrecer cambiarlas", async () => {
  const { guardar } = preparar(true); nombre("Renombrado"); await enviar();
  expect(guardar.mock.calls[0]?.[0].mascotaIds).toEqual(album.mascotas.map((m) => m.mascotaId));
  expect(screen.queryByRole("checkbox")).toBeNull();
});
it("un rechazo conserva los datos y permite reintentar", async () => {
  const { guardar } = preparar(); guardar.mockRejectedValueOnce(new Error("No disponible")); nombre("Recuerdos");
  await enviar(); expect(screen.getByRole("alert").textContent).toContain("No disponible");
  expect((screen.getByLabelText("Nombre") as HTMLInputElement).value).toBe("Recuerdos");
  await enviar(); await waitFor(() => expect(guardar).toHaveBeenCalledTimes(2));
});
it("muestra el rechazo real de Premium y conserva el formulario sin simular el guardado", async () => {
  const { guardar, cerrar } = preparar();
  guardar.mockRejectedValueOnce(new ApiError("Se requiere Premium vigente.", {
    kind: "backend",
    status: 403,
    code: "PREMIUM_REQUERIDO",
  }));
  nombre("Recuerdos");

  await enviar();

  expect(screen.getByRole("alert").textContent).toBe("Se requiere Premium vigente.");
  expect(screen.getByRole("dialog")).toBeDefined();
  expect(cerrar).not.toHaveBeenCalled();
});
it("cancelar no guarda", async () => {
  const { guardar, cerrar } = preparar(); nombre("Recuerdos");
  await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(cerrar).toHaveBeenCalledOnce(); expect(guardar).not.toHaveBeenCalled();
});
