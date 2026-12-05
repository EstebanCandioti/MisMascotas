import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { PhotoFormDialog } from "@/features/photos/photo-form-dialog";
import type { PhotoRequest } from "@/features/photos/types";
function preparar() {
  const guardar = vi.fn<(request: PhotoRequest) => Promise<void>>(async () => {});
  const cerrar = vi.fn(); render(<PhotoFormDialog onSave={guardar} onClose={cerrar} />);
  return { guardar, cerrar };
}
function url(valor: string) { fireEvent.change(screen.getByLabelText("URL de la imagen"), { target: { value: valor } }); }
async function enviar() { await userEvent.click(screen.getByRole("button", { name: "Agregar foto" })); }
it("conserva parámetros de URL y formato vacío como null", async () => {
  const { guardar } = preparar(); url("https://imagenes.test/foto.jpg?x=1&y=2"); await enviar();
  expect(guardar).toHaveBeenCalledExactlyOnceWith({ urlArchivo: "https://imagenes.test/foto.jpg?x=1&y=2", formato: null });
});
it.each(["", "   ", "sin-url", "/imagen.jpg"])("URL incompleta o vacía (%j) no se envía", async (valor) => {
  const { guardar } = preparar(); url(valor); await enviar(); expect(guardar).not.toHaveBeenCalled();
});
it("formato de 20 caracteres se conserva y no permite el siguiente", async () => {
  const { guardar } = preparar(); url("https://imagenes.test/foto.jpg");
  await userEvent.type(screen.getByLabelText("Formato (opcional)"), "a".repeat(21)); await enviar();
  expect(guardar.mock.calls[0]?.[0].formato).toBe("a".repeat(20));
});
it("fallo de guardado conserva la URL y permite reintentar", async () => {
  const { guardar } = preparar(); guardar.mockRejectedValueOnce(new Error("Sin conexión")); url("https://imagenes.test/a.jpg");
  await enviar(); expect(screen.getByRole("alert").textContent).toContain("Sin conexión");
  expect((screen.getByLabelText("URL de la imagen") as HTMLInputElement).value).toBe("https://imagenes.test/a.jpg");
  await enviar(); expect(guardar).toHaveBeenCalledTimes(2);
});
it("cancelar no crea una foto", async () => {
  const { guardar, cerrar } = preparar(); await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(cerrar).toHaveBeenCalledOnce(); expect(guardar).not.toHaveBeenCalled();
});
