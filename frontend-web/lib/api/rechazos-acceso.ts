type RechazoAcceso = { ruta: string; estado: 403 | 404 };
const suscriptores = new Set<(rechazo: RechazoAcceso) => void>();

/** Notifica un rechazo; no cambia la sesión ni vuelve a enviar la petición. */
export function notificarRechazoAcceso(rechazo: RechazoAcceso): void {
  for (const suscriptor of suscriptores) suscriptor(rechazo);
}
export function observarRechazosAcceso(suscriptor: (rechazo: RechazoAcceso) => void): () => void {
  suscriptores.add(suscriptor);
  return () => { suscriptores.delete(suscriptor); };
}
