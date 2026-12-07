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

it("R01/R02: retirar la seleccionada conserva el ID y bloquea también un submit directo", async () => {
  const luna = mascota({ idMascota: "luna", nombre: "Luna" });
  const milo = mascota({ idMascota: "milo", nombre: "Milo" });
  const guardar = vi.fn(async () => {});
  const vista = render(<ReminderFormDialog pets={[luna, milo]} onSave={guardar} onClose={vi.fn()} />);
  cambiar("Título", "Vacuna de Luna"); cambiar("Fecha", "2026-12-06"); cambiar("Hora", "17:00");
  vista.rerender(<ReminderFormDialog pets={[milo]} onSave={guardar} onClose={vi.fn()} />);
  expect(screen.getByLabelText("Mascota").querySelector("option:checked")?.getAttribute("value")).toBe("luna");
  expect((screen.getByRole("button", { name: "Crear recordatorio" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByLabelText("Título") as HTMLInputElement).value).toBe("Vacuna de Luna");
  fireEvent.submit(screen.getByRole("button", { name: "Crear recordatorio" }).closest("form")!);
  expect(guardar).not.toHaveBeenCalled();
});
it("R03: recuperar permisos conserva el borrador y cambiar mascota requiere selección explícita", async () => {
  const luna = mascota({ idMascota: "luna", nombre: "Luna" }); const milo = mascota({ idMascota: "milo", nombre: "Milo" });
  const guardar = vi.fn(async () => {}); const cerrar = vi.fn();
  const vista = render(<ReminderFormDialog pets={[luna, milo]} onSave={guardar} onClose={cerrar} />);
  cambiar("Título", "Vacuna de Luna"); cambiar("Fecha", "2026-12-06"); cambiar("Hora", "17:00");
  vista.rerender(<ReminderFormDialog pets={[]} puedeGuardar={false} onSave={guardar} onClose={cerrar} />);
  vista.rerender(<ReminderFormDialog pets={[milo, luna]} onSave={guardar} onClose={cerrar} />);
  expect(screen.getByLabelText("Mascota").querySelector("option:checked")?.getAttribute("value")).toBe("luna");
  expect((screen.getByLabelText("Título") as HTMLInputElement).value).toBe("Vacuna de Luna");
  cambiar("Mascota", "milo"); await enviar();
  expect(guardar).toHaveBeenCalledWith(expect.objectContaining({ mascotaId: "milo", titulo: "Vacuna de Luna" }));
});
it("R04: reordenar la colección no cambia la mascota seleccionada", () => {
  const luna = mascota({ idMascota: "luna" }); const milo = mascota({ idMascota: "milo" }); const guardar = vi.fn();
  const vista = render(<ReminderFormDialog pets={[luna, milo]} onSave={guardar} onClose={vi.fn()} />);
  cambiar("Mascota", "milo");
  vista.rerender(<ReminderFormDialog pets={[milo, luna]} onSave={guardar} onClose={vi.fn()} />);
  expect(screen.getByLabelText("Mascota").querySelector("option:checked")?.getAttribute("value")).toBe("milo");
});
it("R04: editar no permite reemplazar la asociación mediante el campo oculto", async () => {
  const luna = mascota({ idMascota: "luna", nombre: "Luna" }); const milo = mascota({ idMascota: "milo", nombre: "Milo" });
  const guardar = vi.fn();
  const { recordatorio } = await import("../compartido/datos");
  render(<ReminderFormDialog pets={[luna, milo]} reminder={{ ...recordatorio, mascotaId: "luna", mascotaNombre: "Luna" }} onSave={guardar} onClose={vi.fn()} />);
  const oculto = screen.getByRole("dialog").querySelector('input[name="mascotaId"]')!;
  fireEvent.change(oculto, { target: { value: "milo" } });
  await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
  expect(guardar).toHaveBeenCalledWith(expect.objectContaining({ mascotaId: "luna" }));
});
