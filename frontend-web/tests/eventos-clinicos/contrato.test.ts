import { comprobarContrato } from "../compartido/contratos";

comprobarContrato("EventoClinicoResponseDTO", "features/clinical-events/types.ts", "ClinicalEventResponse", {"nulos": ["registradoPorNombre", "nombre", "dosis", "valorPeso", "motivo", "diagnostico", "observaciones"]});
comprobarContrato("EventoClinicoRequestDTO", "features/clinical-events/types.ts", "ClinicalEventRequest", {"solicitud": true});
