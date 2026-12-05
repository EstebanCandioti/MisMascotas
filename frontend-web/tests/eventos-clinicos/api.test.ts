import { vi } from "vitest";
import * as api from "@/features/clinical-events/api";
import type { ClinicalEventRequest } from "@/features/clinical-events/types";
import { evento, ID, AHORA } from "../compartido/datos";
import { probarErrores, probarHttp } from "../compartido/http";
vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.prueba" }));
const solicitudes: ClinicalEventRequest[] = [
  { mascotaId: ID, tipo: "PESO", fecha: AHORA, valorPeso: 0.01 },
  { mascotaId: ID, tipo: "VACUNA", fecha: AHORA, nombre: "Antirrábica 🐾" },
  { mascotaId: ID, tipo: "MEDICACION", fecha: AHORA, nombre: "Medicación", dosis: "0,5 ml" },
  { mascotaId: ID, tipo: "CONSULTA_VETERINARIA", fecha: AHORA, motivo: "Control" },
];
for (const solicitud of solicitudes) probarHttp({ nombre: `alta ${solicitud.tipo}: conserva valores y omite opcionales ausentes`, llamar: () => api.createClinicalEvent(ID, solicitud), ruta: `/mascotas/${ID}/eventos-clinicos`, metodo: "POST", cuerpo: solicitud, respuesta: { ...evento, ...solicitud }, estado: 201 });
probarHttp({ nombre: "listado vacío sin filtro", llamar: () => api.listClinicalEventsByPet(ID), ruta: `/mascotas/${ID}/eventos-clinicos`, respuesta: [] });
probarHttp({ nombre: "codifica filtro e identificador", llamar: () => api.listClinicalEventsByPet("a/b", "PESO &tipo=X"), ruta: "/mascotas/a%2Fb/eventos-clinicos?tipo=PESO%20%26tipo%3DX", respuesta: [] });
probarHttp({ nombre: "detalle conserva campos null y decimal", llamar: () => api.getClinicalEvent(ID), ruta: `/eventos-clinicos/${ID}`, respuesta: evento });
probarHttp({ nombre: "edición conserva el peso máximo acordado", llamar: () => api.updateClinicalEvent(ID, { mascotaId: ID, tipo: "PESO", fecha: AHORA, valorPeso: 300 }), ruta: `/eventos-clinicos/${ID}`, metodo: "PUT", cuerpo: { mascotaId: ID, tipo: "PESO", fecha: AHORA, valorPeso: 300 }, respuesta: evento });
probarHttp({ nombre: "borrado 204", llamar: () => api.deleteClinicalEvent(ID), ruta: `/eventos-clinicos/${ID}`, metodo: "DELETE", estado: 204 });
probarErrores(() => api.getClinicalEvent(ID));
