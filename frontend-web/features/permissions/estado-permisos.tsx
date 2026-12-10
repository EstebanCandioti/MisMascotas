"use client";
import { useConsultaPermisos } from "./use-permisos-mascota";

export function EstadoPermisos({ silencioso = false }: { silencioso?: boolean }) {
  const { estado, error, recargar } = useConsultaPermisos();
  if (silencioso) return null;
  if (estado === "cargando") return <p role="status">Consultando permisos de cuidado compartido…</p>;
  if (estado === "error") return <p className="auth-error" role="alert">No pudimos actualizar los permisos compartidos: {error?.message} <button type="button" onClick={() => void recargar()}>Reintentar permisos</button></p>;
  return null;
}
