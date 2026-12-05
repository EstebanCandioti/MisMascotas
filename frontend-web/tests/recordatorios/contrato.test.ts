import { comprobarContrato } from "../compartido/contratos";

comprobarContrato("RecordatorioResponseDTO", "features/reminders/types.ts", "ReminderResponse", {"nulos": ["intervaloValor", "intervaloUnidad", "diaSemana", "fechaFin", "confirmadoPorId", "confirmadoEn", "estado"]});
comprobarContrato("RecordatorioRequestDTO", "features/reminders/types.ts", "ReminderRequest", {"solicitud": true});
