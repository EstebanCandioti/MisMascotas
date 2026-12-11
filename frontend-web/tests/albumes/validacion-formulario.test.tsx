import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AlbumFormDialog } from "@/features/albums/album-form-dialog";
import { mascota } from "../compartido/datos";
function preparar(sinMascotas = false) {
  const guardar = vi.fn(async () => {});
  render(<AlbumFormDialog pets={sinMascotas ? [] : [mascota()]} onSave={guardar} onClose={vi.fn()} />);
  return guardar;
}
const nombre = (valor: string) => fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: valor } });
const enviar = () => fireEvent.submit(screen.getByRole("button", { name: "Crear álbum" }).closest("form")!);
it.each(["", "   "])("submit álbum: nombre %j no llega al guardado", (valor) => {
  const guardar = preparar(); nombre(valor); enviar(); expect(guardar).not.toHaveBeenCalled(); expect(screen.getByRole("alert")).toBeDefined();
});
it("submit álbum: sin mascota no se guarda aunque se saltee required", () => {
  const guardar = preparar(true); nombre("Recuerdos"); enviar(); expect(guardar).not.toHaveBeenCalled(); expect(screen.getByRole("alert")).toBeDefined();
});
it("submit álbum: corregir nombre conserva mascota y permite guardar", () => {
  const guardar = preparar(); enviar(); nombre("  Recuerdos QA  "); enviar();
  expect(guardar).toHaveBeenCalledExactlyOnceWith({ nombre: "Recuerdos QA", descripcion: null, mascotaIds: [mascota().idMascota] });
  expect(screen.queryByRole("alert")).toBeNull();
});
