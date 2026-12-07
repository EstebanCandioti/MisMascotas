import { vi } from "vitest";
import * as api from "@/features/reminders/api";
import type { ReminderRequest } from "@/features/reminders/types";
import { recordatorio, ID, AHORA } from "../compartido/datos";
import { probarErrores, probarHttp } from "../compartido/http";
vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.prueba" }));
const base = { mascotaId: ID, titulo: "Medicación 🐾", tipo: "MEDICACION" as const, fechaHoraInicio: AHORA, fechaFin: null };
const solicitudes: ReminderRequest[] = [
  { ...base, modalidad: "unica", intervaloValor: null, intervaloUnidad: null, diasSemana: null },
  { ...base, modalidad: "recurrente", intervaloValor: 1, intervaloUnidad: "dias", diasSemana: null },
  { ...base, modalidad: "dias_semana", intervaloValor: null, intervaloUnidad: null, diasSemana: "LUNES,MIERCOLES" },
];
for (const solicitud of solicitudes) probarHttp({ nombre: `alta ${solicitud.modalidad}: conserva programación y null explícitos`, llamar: () => api.createReminder(ID, solicitud), ruta: `/mascotas/${ID}/recordatorios`, metodo: "POST", cuerpo: solicitud, respuesta: { ...recordatorio, modalidad: solicitud.modalidad, intervaloValor: solicitud.intervaloValor, intervaloUnidad: solicitud.intervaloUnidad, diaSemana: solicitud.diasSemana }, estado: 201 });
probarHttp({ nombre: "lista vacía", llamar: () => api.listRemindersByPet(ID), ruta: `/mascotas/${ID}/recordatorios`, respuesta: [] });
probarHttp({ nombre: "serie sin ocurrencia conserva campos omitidos", llamar: () => api.getReminder(ID), ruta: `/recordatorios/${ID}`, respuesta: recordatorio });
probarHttp({ nombre: "ocurrencia conserva ID y fecha programada propios", llamar: () => api.getReminder(ID), ruta: `/recordatorios/${ID}`, respuesta: { ...recordatorio, idOcurrencia: ID, fechaProgramada: AHORA } });
probarHttp({ nombre: "edición envía programación completa", llamar: () => api.updateReminder(ID, solicitudes[0]!), ruta: `/recordatorios/${ID}`, metodo: "PUT", cuerpo: solicitudes[0], respuesta: recordatorio });
for (const estado of ["ACTIVO", "INACTIVO", "COMPLETADO"] as const) probarHttp({ nombre: `cambio de estado ${estado}`, llamar: () => api.updateReminderState(ID, estado), ruta: `/recordatorios/${ID}/estado?nuevoEstado=${estado}`, metodo: "PATCH", respuesta: recordatorio });
probarHttp({ nombre: "confirmación de único sin cuerpo", llamar: () => api.confirmReminder(ID), ruta: `/recordatorios/${ID}/confirmacion`, metodo: "PATCH", respuesta: recordatorio });
probarHttp({ nombre: "desmarcar único sin cuerpo", llamar: () => api.unconfirmReminder(ID), ruta: `/recordatorios/${ID}/confirmacion`, metodo: "DELETE", respuesta: recordatorio });
probarHttp({ nombre: "borrado 204", llamar: () => api.deleteReminder(ID), ruta: `/recordatorios/${ID}`, metodo: "DELETE", estado: 204 });
probarErrores(() => api.getReminder(ID));

probarHttp({ nombre: "PR11: confirmar ocurrencia transmite su ID", llamar: () => api.confirmReminder(ID, "ocurrencia"), ruta: `/recordatorios/${ID}/confirmacion?idOcurrencia=ocurrencia`, metodo: "PATCH", respuesta: { ...recordatorio, idOcurrencia: "ocurrencia" } });
probarHttp({ nombre: "PR11: desconfirmar ocurrencia transmite su ID", llamar: () => api.unconfirmReminder(ID, "ocurrencia"), ruta: `/recordatorios/${ID}/confirmacion?idOcurrencia=ocurrencia`, metodo: "DELETE", respuesta: { ...recordatorio, idOcurrencia: "ocurrencia" } });
probarHttp({ nombre: "PR11: cambiar estado de ocurrencia transmite su ID", llamar: () => api.updateReminderState(ID, "INACTIVO", "ocurrencia"), ruta: `/recordatorios/${ID}/estado?nuevoEstado=INACTIVO&idOcurrencia=ocurrencia`, metodo: "PATCH", respuesta: recordatorio });
