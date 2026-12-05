import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { ReminderFormDialog } from "@/features/reminders/reminder-form-dialog";
import type { ReminderRequest } from "@/features/reminders/types";
import { mascota } from "../compartido/datos";
function cambiar(etiqueta: string, valor: string) { fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } }); }
function preparar(mascotas = [mascota()]) {
  const guardar = vi.fn<(request: ReminderRequest) => Promise<void>>(async () => {});
  render(<ReminderFormDialog pets={mascotas} onSave={guardar} onClose={vi.fn()} />);
  cambiar("Título", "  Vacuna 🐾  "); cambiar("Fecha", "2026-12-05"); cambiar("Hora", "15:01");
  return guardar;
}
async function enviar() { await userEvent.click(screen.getByRole("button", { name: "Crear recordatorio" })); }
it("un minuto futuro conserva mascota, UTC y programación única con null", async () => {
  const guardar = preparar(); await enviar(); expect(guardar).toHaveBeenCalledExactlyOnceWith({
    mascotaId: mascota().idMascota, titulo: "Vacuna 🐾", tipo: "VISITA_VETERINARIO", fechaHoraInicio: "2026-12-05T18:01:00.000Z",
    modalidad: "unica", intervaloValor: null, intervaloUnidad: null, diasSemana: null, fechaFin: null,
  });
});
it.each(["14:59", "15:00"])("pasado o instante actual (%s) no se guarda", async (hora) => {
  const guardar = preparar(); cambiar("Hora", hora); await enviar(); expect(guardar).not.toHaveBeenCalled();
});
it("ayer no se guarda", async () => {
  const guardar = preparar(); cambiar("Fecha", "2026-12-04"); await enviar(); expect(guardar).not.toHaveBeenCalled();
});
it("título compuesto solo por espacios no se guarda", async () => {
  const guardar = preparar(); cambiar("Título", "   "); await enviar(); expect(guardar).not.toHaveBeenCalled();
});
it("sin mascotas no fabrica una asociación", async () => {
  const guardar = preparar([]); await enviar(); expect(guardar).not.toHaveBeenCalled();
});
it("dos mascotas homónimas se distinguen por ID", async () => {
  const otra = mascota({ idMascota: "00000000-0000-4000-8000-000000000099" });
  const guardar = preparar([mascota(), otra]); cambiar("Mascota", otra.idMascota); await enviar();
  expect(guardar.mock.calls[0]?.[0].mascotaId).toBe(otra.idMascota);
});
it("el rechazo permite reintentar sin perder el título", async () => {
  const guardar = preparar(); guardar.mockRejectedValueOnce(new Error("No disponible"));
  await enviar(); expect(screen.getByRole("alert").textContent).toContain("No disponible"); await enviar(); expect(guardar).toHaveBeenCalledTimes(2);
});
