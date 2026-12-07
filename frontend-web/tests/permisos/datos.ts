import type { AccesoDetalle, Bandeja } from "@/features/cuidado-compartido/tipos";
export const USUARIO = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export function vinculo(cambios: Partial<AccesoDetalle> = {}): AccesoDetalle {
  return { idAcceso: "vinculo", propietarioId: "otro", nombrePropietario: "Dueño QA", invitadoId: USUARIO,
    nombreInvitado: "Invitado QA", emailInvitado: "qa@prueba.local", perfil: "Familia", activo: true, fechaIngreso: "2026-12-01T12:00:00Z", ...cambios };
}
export function bandeja(cuidadosRecibidos: AccesoDetalle[] = []): Bandeja {
  return { cuidadosRecibidos, accesosOtorgados: [], invitacionesEnviadas: [], invitacionesRecibidas: [],
    cupo: { esPremium: false, limite: 3, accesosActivos: 0, invitacionesPendientes: 0, ocupados: 0, disponibles: 3 } };
}
