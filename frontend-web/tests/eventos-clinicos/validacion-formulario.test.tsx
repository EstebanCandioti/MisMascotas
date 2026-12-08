import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ClinicalEventFormDialog } from "@/features/clinical-events/clinical-event-form-dialog";
import { ID } from "../compartido/datos";
const cambiar = (nombre: string, valor: string) => fireEvent.change(screen.getByLabelText(nombre), { target: { value: valor } });
function preparar(tipo = "PESO") {
  const guardar = vi.fn(async () => {});
  render(<ClinicalEventFormDialog petId={ID} petName="Luna" onSave={guardar} onClose={vi.fn()} />);
  cambiar("Tipo", tipo); cambiar("Fecha", "2026-12-05"); cambiar("Hora", "15:00");
  if (tipo === "PESO") cambiar("Peso (kg)", "1.25");
  return guardar;
}
const enviar = () => fireEvent.submit(screen.getByRole("button", { name: "Registrar evento" }).closest("form")!);
it.each([["Fecha","2026-02-30"], ["Fecha",""], ["Hora",""], ["Fecha","2026-12-06"]])("submit clínico: rechaza %s=%j sin guardar", (campo, valor) => {
  const guardar = preparar(); cambiar(campo, valor); enviar();
  expect(guardar).not.toHaveBeenCalled(); expect(screen.getByRole("alert").textContent).toContain("fecha y hora válidas");
});
it.each(["", "0", "-1", "300.01"])("submit clínico: rechaza peso %j sin depender de min, max o required", (peso) => {
  const guardar = preparar(); cambiar("Peso (kg)", peso); enviar();
  expect(guardar).not.toHaveBeenCalled(); expect(screen.getByRole("alert").textContent).toContain("peso");
});
it.each(["VACUNA", "MEDICACION", "CONSULTA_VETERINARIA"])("submit clínico: %s exige sus campos obligatorios", (tipo) => {
  const guardar = preparar(tipo); enviar(); expect(guardar).not.toHaveBeenCalled(); expect(screen.getByRole("alert")).toBeDefined();
});
it("submit clínico: medicación con nombre pero sin dosis no se guarda", () => {
  const guardar = preparar("MEDICACION"); cambiar("Nombre de la medicación", "Medicación QA"); enviar();
  expect(guardar).not.toHaveBeenCalled(); expect(screen.getByRole("alert").textContent).toContain("dosis");
});
it("submit clínico: corregir fecha vacía permite guardar y retira el error", () => {
  const guardar = preparar(); cambiar("Fecha", ""); enviar(); cambiar("Fecha", "2026-12-05"); enviar();
  expect(guardar).toHaveBeenCalledExactlyOnceWith({ mascotaId: ID, tipo: "PESO", fecha: "2026-12-05T18:00:00.000Z", valorPeso: 1.25 });
  expect(screen.queryByRole("alert")).toBeNull();
});
