import { expect, it } from "vitest";
import { enrichReminder, isReminderConfirmed, sortReminders } from "@/features/reminders/mappers";
import { recordatorio, mascota, ID } from "../compartido/datos";
it("incorpora el nombre por ID sin modificar datos de programación ni la respuesta", () => {
  const resultado = enrichReminder(recordatorio, [mascota({ idMascota: ID, nombre: "Ámbar" })]);
  expect(resultado).toEqual({ ...recordatorio, mascotaNombre: "Ámbar" }); expect(recordatorio).not.toHaveProperty("mascotaNombre");
});
it("mascota no disponible no elimina el recordatorio", () => {
  expect(enrichReminder(recordatorio, [])).toEqual({ ...recordatorio, mascotaNombre: "Mascota" });
});
it("confirmación ausente se distingue de confirmación informada", () => {
  expect(isReminderConfirmed(recordatorio)).toBe(false);
  expect(isReminderConfirmed({ confirmadoPorId: ID, confirmadoEn: "2026-12-05T18:00:00Z" })).toBe(true);
});
it("ordena únicos futuros antes que vencidos sin mutar la lista", () => {
  const pasado = { ...recordatorio, mascotaNombre: "Luna", fechaHoraInicio: "2026-12-05T17:59:00Z" };
  const futuro = { ...recordatorio, mascotaNombre: "Luna", fechaHoraInicio: "2026-12-05T18:01:00Z" };
  const entrada = [pasado, futuro]; expect(sortReminders(entrada)).toEqual([futuro, pasado]); expect(entrada).toEqual([pasado, futuro]);
});
it("una ocurrencia se ordena por fechaProgramada y no por el inicio histórico de su serie", () => {
  const unico = { ...recordatorio, idRecordatorio: "unico", mascotaNombre: "Luna", fechaHoraInicio: "2026-12-05T19:00:00Z" };
  const ocurrencia = { ...recordatorio, mascotaNombre: "Luna", modalidad: "recurrente" as const, fechaHoraInicio: "2026-01-01T18:00:00Z", idOcurrencia: ID, fechaProgramada: "2026-12-05T18:30:00Z" };
  expect(sortReminders([unico, ocurrencia])).toEqual([ocurrencia, unico]);
});
