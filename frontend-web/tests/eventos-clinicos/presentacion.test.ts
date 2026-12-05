import { expect, it } from "vitest";
import { clinicalEventSummary, enrichClinicalEvent, sortClinicalEvents } from "@/features/clinical-events/mappers";
import { evento, mascota, ID } from "../compartido/datos";
it("asocia por ID aunque haya mascotas homónimas", () => {
  const pets = [mascota({ nombre: "Luna", idMascota: ID }), mascota({ nombre: "Luna" })];
  const resultado = enrichClinicalEvent(evento, pets);
  expect(resultado).toEqual({ ...evento, mascotaNombre: "Luna" });
  expect(evento).not.toHaveProperty("mascotaNombre");
});
it("sin mascota disponible conserva el evento y usa una etiqueta local", () => {
  expect(enrichClinicalEvent(evento, [])).toEqual({ ...evento, mascotaNombre: "Mascota" });
});
it("ordena por instante aunque las fechas tengan offsets distintos, sin mutar la entrada", () => {
  const antiguo = { ...evento, idEvento: "antiguo", fecha: "2026-12-05T14:59:00-03:00", mascotaNombre: "Luna" };
  const nuevo = { ...evento, idEvento: "nuevo", fecha: "2026-12-05T18:01:00Z", mascotaNombre: "Luna" };
  const entrada = [antiguo, nuevo]; expect(sortClinicalEvents(entrada)).toEqual([nuevo, antiguo]); expect(entrada).toEqual([antiguo, nuevo]);
});
it("peso decimal se muestra sin convertirlo a entero", () => {
  expect(clinicalEventSummary({ ...evento, mascotaNombre: "Luna" })).toBe("0.01 kg");
});
it("consulta sin motivo informado tiene descripción legible", () => {
  expect(clinicalEventSummary({ ...evento, tipo: "CONSULTA_VETERINARIA", motivo: null, mascotaNombre: "Luna" })).toBe("Consulta veterinaria");
});
