import { vi } from "vitest";
import { consultarCuidadoCompartido } from "@/features/cuidado-compartido/api";
import { probarErrores, probarHttp } from "../compartido/http";
import { bandeja, vinculo } from "./datos";
vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.prueba" }));
probarHttp({ nombre: "PR04: GET autenticado sin body ni usuarioId", llamar: consultarCuidadoCompartido, ruta: "/cuidado-compartido/me", respuesta: bandeja([vinculo()]) });
probarErrores(consultarCuidadoCompartido);
