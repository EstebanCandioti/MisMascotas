export type PerfilMascota = "propietario" | "familiar" | "cuidador" | "sinAcceso";
export type MascotaConPropietario = { idMascota: string; propietarioId: string };
export type PermisosMascota = {
  puedeConsultar: boolean;
  puedeEditarPerfil: boolean;
  puedeEliminarMascota: boolean;
  puedeCambiarAvatar: boolean;
  puedeQuitarImagen: boolean;
  puedeAsignarFoto: boolean;
  puedeGestionarSalud: boolean;
  puedeConfirmarRecordatorio: boolean;
  puedeDesconfirmarRecordatorio: boolean;
  puedeGestionarMultimedia: boolean;
  puedeEliminarMultimedia: boolean;
};
