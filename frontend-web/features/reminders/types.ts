export const reminderTypes = [
  "PIPETA_ANTIPARASITARIO",
  "VISITA_VETERINARIO",
  "MEDICACION",
  "VACUNA",
  "OTRO",
] as const;

export type ReminderType = (typeof reminderTypes)[number];

export const reminderStates = ["ACTIVO", "INACTIVO", "COMPLETADO"] as const;

export type ReminderState = (typeof reminderStates)[number];

export type ReminderMode = "unica" | "recurrente" | "dias_semana";
export type ReminderIntervalUnit = "dias" | "semanas" | "meses" | "anios";
export type ReminderTemporalStatus = "INACTIVO" | "COMPLETADO" | "VENCIDO" | "PROXIMO" | "PENDIENTE";

export type ReminderResponse = {
  idRecordatorio: string;
  mascotaId: string;
  titulo: string;
  tipo: ReminderType;
  fechaHoraInicio: string;
  modalidad: ReminderMode;
  intervaloValor: number | null;
  intervaloUnidad: ReminderIntervalUnit | null;
  diaSemana: string | null;
  fechaFin: string | null;
  creadoPorId: string;
  creadoEn: string;
  confirmadoPorId: string | null;
  confirmadoEn: string | null;
  estado: ReminderState | null;
  situacionTemporal: ReminderTemporalStatus;
  puedeConfirmar: boolean;
  // El backend omite estos campos cuando la respuesta no corresponde a una ocurrencia.
  idOcurrencia?: string;
  fechaProgramada?: string;
};

export type Reminder = ReminderResponse & {
  mascotaNombre: string;
};

type ReminderBaseRequest = {
  mascotaId: string;
  titulo: string;
  tipo: ReminderType;
  fechaHoraInicio: string;
  fechaFin: string | null;
};

// Cada modalidad admite solo los campos de programación aceptados por el backend.
// Los rangos numéricos y las fechas se validan al enviar el formulario y en el servidor.
export type ReminderRequest = ReminderBaseRequest & (
  | {
    modalidad: "unica";
    intervaloValor: null;
    intervaloUnidad: null;
    diasSemana: null;
  }
  | {
    modalidad: "recurrente";
    intervaloValor: number;
    intervaloUnidad: ReminderIntervalUnit;
    diasSemana: null;
  }
  | {
    modalidad: "dias_semana";
    intervaloValor: null;
    intervaloUnidad: null;
    // Días separados por coma, por ejemplo: LUNES,MIERCOLES,VIERNES.
    diasSemana: string;
  }
);

export type RemindersStatus = "idle" | "loading" | "success" | "error";
