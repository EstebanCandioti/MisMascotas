import type { PerfilCompartido } from "@/features/cuidado-compartido/tipos";
export const familiar: PerfilCompartido = "Familia";
// @ts-expect-error El contrato no acepta un rol global o un perfil inventado.
export const administrador: PerfilCompartido = "Administrador";
// @ts-expect-error El valor normalizado interno no es el enum del contrato HTTP.
export const normalizado: PerfilCompartido = "familiar";
