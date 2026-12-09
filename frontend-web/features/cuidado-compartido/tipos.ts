/** Valores exactos del contrato HTTP; el perfil no es un rol global del usuario. */
export type PerfilCompartido = "Familia" | "Cuidador";
export type AccesoDetalle = {
  idAcceso: string; propietarioId: string; nombrePropietario: string;
  invitadoId: string; nombreInvitado: string; emailInvitado: string;
  perfil: PerfilCompartido; activo: boolean; fechaIngreso: string;
};
export type InvitacionDetalle = {
  idInvitacion: string; propietarioId: string; nombrePropietario: string;
  emailInvitado: string; perfil: PerfilCompartido; estado: string; creadoEn: string; expiraEn: string;
};
export type Cupo = {
  esPremium: boolean; limite: number | null; accesosActivos: number; invitacionesPendientes: number;
  ocupados: number; disponibles: number | null;
};
export type Bandeja = {
  invitacionesEnviadas: InvitacionDetalle[]; invitacionesRecibidas: InvitacionDetalle[];
  accesosOtorgados: AccesoDetalle[]; cuidadosRecibidos: AccesoDetalle[]; cupo: Cupo;
};

export type NuevaInvitacion = { emailInvitado: string; perfil: PerfilCompartido };
export type Aceptacion = { invitacion: InvitacionDetalle; acceso: AccesoDetalle };
