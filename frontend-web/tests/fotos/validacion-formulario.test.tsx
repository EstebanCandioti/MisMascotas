import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PhotoFormDialog } from "@/features/photos/photo-form-dialog";
function preparar() {
  const guardar = vi.fn(async () => {});
  render(<PhotoFormDialog onSave={guardar} onClose={vi.fn()} />); return guardar;
}
const cambiar = (valor: string) => fireEvent.change(screen.getByLabelText("URL de la imagen"), { target: { value: valor } });
const enviar = () => fireEvent.submit(screen.getByRole("button", { name: "Agregar foto" }).closest("form")!);
it.each(["", "   ", "sin-url", "/imagen.jpg"])("submit foto: URL %j no llega al guardado", (url) => {
  const guardar = preparar(); cambiar(url); enviar(); expect(guardar).not.toHaveBeenCalled(); expect(screen.getByRole("alert")).toBeDefined();
});
it("submit foto: corregir URL permite guardar conservando los parámetros", () => {
  const guardar = preparar(); cambiar("sin-url"); enviar(); cambiar("https://imagenes.test/foto.jpg?x=1&y=2"); enviar();
  expect(guardar).toHaveBeenCalledExactlyOnceWith({ urlArchivo: "https://imagenes.test/foto.jpg?x=1&y=2", formato: null });
  expect(screen.queryByRole("alert")).toBeNull();
});
