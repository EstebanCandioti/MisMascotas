import { exportarHistorialClinico } from "@/features/clinical-events/api";

/** Conserva nombres legibles y evita separadores, controles y nombres excesivamente largos. */
function nombreArchivoHistorial(nombreMascota: string): string {
  const limpio = nombreMascota.normalize("NFC").replace(/[<>:"/\\|?*]/g, "-").replace(/\p{Cc}|\p{Cf}/gu, "").replace(/\s+/g, " ").trim();
  const nombre = Array.from(limpio).slice(0, 100).join("").replace(/[. ]+$/g, "") || "mascota";
  return `historial-clinico-${nombre}.pdf`;
}

/** La URL existe únicamente para entregar el archivo al navegador; no se persiste. */
export async function descargarHistorialClinico(mascotaId: string, nombreMascota: string, signal: AbortSignal): Promise<void> {
  const documento = await exportarHistorialClinico(mascotaId, signal);
  signal.throwIfAborted();
  const url = URL.createObjectURL(documento);
  const enlace = document.createElement("a");
  try {
    enlace.href = url;
    enlace.download = nombreArchivoHistorial(nombreMascota);
    document.body.appendChild(enlace);
    enlace.click();
  } finally {
    enlace.remove();
    // Se libera después de que el navegador haya procesado el clic.
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
