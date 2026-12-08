import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ReminderFormDialog } from "@/features/reminders/reminder-form-dialog";
import { mascota } from "../compartido/datos";
const cambiar = (nombre: string, valor: string) => fireEvent.change(screen.getByLabelText(nombre), { target: { value: valor } });
function preparar(sinMascotas = false) {
  const guardar = vi.fn(async () => {});
  render(<ReminderFormDialog pets={sinMascotas ? [] : [mascota()]} onSave={guardar} onClose={vi.fn()} />);
  cambiar("Título", "Vacuna QA"); cambiar("Fecha", "2026-12-05"); cambiar("Hora", "15:01");
  return guardar;
}
const enviar = () => fireEvent.submit(screen.getByRole("button", { name: "Crear recordatorio" }).closest("form")!);
it.each([["Fecha","2026-02-30"], ["Fecha",""], ["Hora",""], ["Fecha","2026-12-04"], ["Hora","15:00"]])("submit recordatorio: rechaza %s=%j sin guardar", (campo, valor) => {
  const guardar = preparar(); cambiar(campo, valor); enviar(); expect(guardar).not.toHaveBeenCalled(); expect(screen.getByRole("alert")).toBeDefined();
});
it.each(["", "   "])("submit recordatorio: título %j no se guarda", (titulo) => {
  const guardar = preparar(); cambiar("Título", titulo); enviar(); expect(guardar).not.toHaveBeenCalled(); expect(screen.getByRole("alert").textContent).toContain("título");
});
it("submit recordatorio: sin mascota no se invoca el guardado", () => {
  const guardar = preparar(true); enviar(); expect(guardar).not.toHaveBeenCalled(); expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
});
it("submit recordatorio: corregir hora permite guardar sin alterar la mascota", () => {
  const guardar = preparar(); cambiar("Hora", ""); enviar(); cambiar("Hora", "15:01"); enviar();
  expect(guardar).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ mascotaId: mascota().idMascota, fechaHoraInicio: "2026-12-05T18:01:00.000Z" }));
  expect(screen.queryByRole("alert")).toBeNull();
});
