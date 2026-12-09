const ORIGEN_DE_VALIDACION = "https://mismascotas.invalid";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const rutaPermitida = new RegExp(`^/(?:inicio|mascotas(?:/${UUID})?|albumes(?:/${UUID})?|recordatorios|eventos|perfil|configuracion|cuidadores|cuidado-compartido)$`, "i");
export const esIdInvitacion = (valor: string) => new RegExp(`^${UUID}$`, "i").test(valor);

/** El destino se trata como entrada no confiable, nunca como una URL de redirección libre. */
export function validarDestinoAutenticacion(valor: string | null | undefined): string {
  if (!valor || valor.length > 2048 || !valor.startsWith("/") || valor.startsWith("//") || /[\\\u0000-\u0020\u007f]/.test(valor)) return "/inicio";
  try {
    const destino = new URL(valor, ORIGEN_DE_VALIDACION);
    if (destino.origin !== ORIGEN_DE_VALIDACION || !rutaPermitida.test(destino.pathname)) return "/inicio";
    return destino.pathname + destino.search + destino.hash;
  } catch { return "/inicio"; }
}

export function construirRutaLogin(destino: string): string {
  const ruta = validarDestinoAutenticacion(destino);
  return ruta === "/inicio" ? "/login" : `/login?${new URLSearchParams({ returnTo: ruta })}`;
}
