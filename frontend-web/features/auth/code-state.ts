import type { EstadoCodigoResponse } from "@/features/auth/types";
import type { StoredPreAuth } from "@/lib/auth/session-storage";

/** Convierte la espera relativa del servidor en un plazo local que no se reinicia al recargar. */
export function actualizarEstadoDeCodigo(
  preautenticacion: Pick<StoredPreAuth, "token" | "tipo" | "mensaje">,
  estado: EstadoCodigoResponse,
): StoredPreAuth {
  return {
    token: preautenticacion.token,
    tipo: preautenticacion.tipo,
    mensaje: preautenticacion.mensaje,
    intentosRestantes: estado.intentosRestantes,
    reenvioDisponibleEn: Date.now() + estado.reenvioDisponibleEnSegundos * 1000,
  };
}
