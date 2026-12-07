import { apiRequest } from "@/lib/api/api-client";
import type { Bandeja } from "./tipos";

export function consultarCuidadoCompartido(): Promise<Bandeja> {
  return apiRequest("/cuidado-compartido/me", { authenticated: true });
}
