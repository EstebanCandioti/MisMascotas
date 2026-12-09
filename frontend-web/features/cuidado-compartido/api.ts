import { apiRequest } from "@/lib/api/api-client";
import type { AccesoDetalle, Aceptacion, Bandeja, InvitacionDetalle, NuevaInvitacion } from "./tipos";

const base = "/cuidado-compartido";
export function consultarCuidadoCompartido(): Promise<Bandeja> {
  return apiRequest(`${base}/me`, { authenticated: true });
}
export function enviarInvitacion(solicitud: NuevaInvitacion): Promise<InvitacionDetalle> {
  return apiRequest(`${base}/invitaciones`, { method: "POST", authenticated: true, body: solicitud });
}
export function aceptarInvitacion(id: string): Promise<Aceptacion> {
  return apiRequest(`${base}/invitaciones/${encodeURIComponent(id)}/aceptar`, { method: "POST", authenticated: true });
}
export function rechazarInvitacion(id: string): Promise<InvitacionDetalle> {
  return apiRequest(`${base}/invitaciones/${encodeURIComponent(id)}/rechazar`, { method: "POST", authenticated: true });
}
export function cancelarInvitacion(id: string): Promise<InvitacionDetalle> {
  return apiRequest(`${base}/invitaciones/${encodeURIComponent(id)}/cancelar`, { method: "POST", authenticated: true });
}
export function quitarAcceso(id: string): Promise<AccesoDetalle> {
  return apiRequest(`${base}/accesos/${encodeURIComponent(id)}`, { method: "DELETE", authenticated: true });
}
export function salirDelCuidado(id: string): Promise<AccesoDetalle> {
  return apiRequest(`${base}/accesos/${encodeURIComponent(id)}/salir`, { method: "POST", authenticated: true });
}

export function consultarInvitacion(id: string, signal?: AbortSignal): Promise<InvitacionDetalle> {
  return apiRequest(`${base}/invitaciones/${encodeURIComponent(id)}`, { authenticated: true, ...(signal ? { signal } : {}) });
}
