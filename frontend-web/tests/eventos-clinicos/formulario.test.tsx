import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { ClinicalEventFormDialog } from "@/features/clinical-events/clinical-event-form-dialog";
import type { ClinicalEventRequest } from "@/features/clinical-events/types";
import { ID } from "../compartido/datos";
function cambiar(etiqueta: string, valor: string) { fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } }); }
function preparar(tipo = "PESO") {
  const guardar = vi.fn<(request: ClinicalEventRequest) => Promise<void>>(async () => {});
  render(<ClinicalEventFormDialog petId={ID} petName="Luna" onSave={guardar} onClose={vi.fn()} />);
  cambiar("Tipo", tipo); cambiar("Fecha", "2026-12-05"); cambiar("Hora", "15:00");
  return guardar;
}
async function enviar() { await userEvent.click(screen.getByRole("button", { name: "Registrar evento" })); }
it.each([0.01, 300])("peso límite %s kg conserva valor y fecha argentina convertida a UTC", async (peso) => {
  const guardar = preparar(); cambiar("Peso (kg)", String(peso)); await enviar();
  expect(guardar).toHaveBeenCalledExactlyOnceWith({ mascotaId: ID, tipo: "PESO", fecha: "2026-12-05T18:00:00.000Z", valorPeso: peso });
});
it.each([0, -1, 300.01])("peso fuera de rango %s no se guarda", async (peso) => {
  const guardar = preparar(); cambiar("Peso (kg)", String(peso)); await enviar(); expect(guardar).not.toHaveBeenCalled();
});
it("día futuro no se guarda", async () => {
  const guardar = preparar(); cambiar("Peso (kg)", "1"); cambiar("Fecha", "2026-12-06"); await enviar(); expect(guardar).not.toHaveBeenCalled();
});
it("medicación sin dosis no se guarda", async () => {
  const guardar = preparar("MEDICACION"); cambiar("Nombre de la medicación", "Antibiótico"); await enviar(); expect(guardar).not.toHaveBeenCalled();
});
it("consulta con diagnóstico vacío omite opcionales en vez de inventar texto", async () => {
  const guardar = preparar("CONSULTA_VETERINARIA"); cambiar("Motivo", "  Control 🐾  "); await enviar();
  expect(guardar).toHaveBeenCalledExactlyOnceWith({ mascotaId: ID, tipo: "CONSULTA_VETERINARIA", fecha: "2026-12-05T18:00:00.000Z", motivo: "Control 🐾" });
});
it("cambiar vacuna por peso no envía campos del tipo anterior", async () => {
  const guardar = preparar("VACUNA"); cambiar("Nombre de la vacuna", "Antirrábica"); cambiar("Tipo", "PESO"); cambiar("Peso (kg)", "0.5"); await enviar();
  expect(guardar).toHaveBeenCalledExactlyOnceWith({ mascotaId: ID, tipo: "PESO", fecha: "2026-12-05T18:00:00.000Z", valorPeso: 0.5 });
});
it("error de guardado conserva el peso para reintentar", async () => {
  const guardar = preparar(); guardar.mockRejectedValueOnce(new Error("Sin conexión")); cambiar("Peso (kg)", "1.25");
  await enviar(); expect(screen.getByRole("alert").textContent).toContain("Sin conexión"); await enviar(); expect(guardar).toHaveBeenCalledTimes(2);
});
