import type { AccesoDetalle } from "@/features/cuidado-compartido/tipos";
import type { MascotaConPropietario, PerfilMascota, PermisosMascota } from "./tipos";

export function obtenerPerfilSobreMascota(
  usuarioId: string | undefined, mascota: MascotaConPropietario | null | undefined,
  vinculos: readonly AccesoDetalle[],
): PerfilMascota {
  if (!usuarioId || !mascota) return "sinAcceso";
  if (mascota.propietarioId === usuarioId) return "propietario";
  const vinculo = vinculos.find((item) => item.activo && item.propietarioId === mascota.propietarioId && item.invitadoId === usuarioId);
  // Un perfil desconocido nunca se convierte en un permiso por descarte.
  if (vinculo?.perfil === "Familia") return "familiar";
  if (vinculo?.perfil === "Cuidador") return "cuidador";
  return "sinAcceso";
}

export function calcularPermisosMascota(perfil: PerfilMascota, esPremium: boolean): PermisosMascota {
  const propietario = perfil === "propietario";
  const salud = propietario || perfil === "familiar";
  const lectura = propietario || perfil === "familiar" || perfil === "cuidador";
  return {
    puedeConsultar: lectura, puedeEditarPerfil: propietario, puedeEliminarMascota: propietario,
    puedeCambiarAvatar: propietario, puedeQuitarImagen: propietario, puedeAsignarFoto: propietario && esPremium,
    puedeGestionarSalud: salud, puedeConfirmarRecordatorio: lectura, puedeDesconfirmarRecordatorio: salud,
    puedeGestionarMultimedia: propietario && esPremium, puedeEliminarMultimedia: propietario,
  };
}
