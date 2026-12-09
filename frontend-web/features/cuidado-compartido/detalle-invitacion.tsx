"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/features/auth/auth-context";
import { ApiError, getApiErrorMessage } from "@/lib/api/api-error";
import { construirRutaLogin } from "@/lib/auth/navegacion-auth";
import { ConfirmacionCuidadoDialog } from "./confirmacion-cuidado-dialog";
import { useCuidadoCompartido } from "./cuidado-compartido-context";
import { useDetalleInvitacion } from "./use-detalle-invitacion";
import type { AccionCuidado } from "./use-gestion-cuidado";

const mensajes: Record<string, string> = {
  EXPIRADA: "Esta invitación venció. Pedile a quien te invitó que la reenvíe.",
  CANCELADA: "La persona que te invitó canceló esta invitación.",
  RECHAZADA: "Esta invitación ya fue rechazada.",
};
export function DetalleInvitacion({ id, ocupado, responder, cerrar }: {
  id: string; ocupado: boolean; responder: (accion: AccionCuidado, id: string) => Promise<boolean>; cerrar: () => void;
}) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const cuidado = useCuidadoCompartido();
  const detalle = useDetalleInvitacion(id);
  const [accion, setAccion] = useState<"aceptar" | "rechazar" | null>(null);
  const [errorRespuesta, setErrorRespuesta] = useState("");
  const [cuentaIncorrecta, setCuentaIncorrecta] = useState(false);
  const cambiando = useRef(false);
  const [errorCambio, setErrorCambio] = useState("");
  const invitacion = detalle.invitacion;
  const esPropietario = invitacion?.propietarioId === user?.idUsuario;
  const esDestinatario = Boolean(invitacion && !esPropietario && user?.email && invitacion.emailInvitado.toLowerCase() === user.email.toLowerCase());
  const otraCuenta = detalle.error?.status === 403 || cuentaIncorrecta;
  const puedeResponder = detalle.estado === "listo" && invitacion?.estado === "PENDIENTE" && esDestinatario && !otraCuenta;

  async function cambiarCuenta() {
    if (cambiando.current) return;
    cambiando.current = true;
    setErrorCambio("");
    try {
      // logout limpia la sesión local inmediatamente; el destino no depende de esa sesión.
      const cierre = logout();
      router.replace(construirRutaLogin(`/cuidado-compartido?${new URLSearchParams({ invitacionId: id })}`));
      await cierre;
    } catch (causa) { setErrorCambio(getApiErrorMessage(causa)); }
    finally { cambiando.current = false; }
  }
  async function confirmar() {
    if (!accion || !puedeResponder) return false;
    try {
      const confirmado = await responder(accion, id);
      if (confirmado) { setErrorRespuesta(""); detalle.recargar(); }
      return confirmado;
    } catch (causa) {
      if (causa instanceof ApiError && [403, 409, 410].includes(causa.status ?? 0)) {
        setErrorRespuesta(getApiErrorMessage(causa));
        setCuentaIncorrecta(causa.status === 403);
        setAccion(null);
        detalle.recargar();
        return false;
      }
      throw causa;
    }
  }
  const accesoActual = cuidado.vinculos.some((v) => v.activo && v.propietarioId === invitacion?.propietarioId);
  return <section className="cuidado-panel cuidado-detalle" aria-labelledby="detalle-invitacion-titulo" aria-busy={detalle.estado === "cargando"}>
    <h2 id="detalle-invitacion-titulo">Invitación de cuidado compartido</h2>
    {!detalle.idValido ? <p role="alert">El enlace de invitación no es válido.</p> : <>
      {detalle.estado === "cargando" && <p role="status">Consultando invitación…</p>}
      {otraCuenta ? <><p role="alert">Esta invitación es para otra cuenta.</p>
        <button className="secondary-action" type="button" onClick={() => void cambiarCuenta()}>Ingresar con otra cuenta</button>
      </> : detalle.error ? <><p role="alert">{detalle.error.status === 404 ? "No encontramos esta invitación." : getApiErrorMessage(detalle.error)}</p>
        {detalle.error.status !== 404 && <button className="secondary-action" onClick={detalle.recargar}>Reintentar consulta</button>}</> : invitacion && <>
        <p><strong>{invitacion.nombrePropietario}</strong> te invita a compartir el cuidado de sus mascotas.</p>
        <p>Perfil ofrecido: <strong>{invitacion.perfil}</strong></p>
        <p>Estado: {({ PENDIENTE: "Pendiente", ACEPTADA: "Aceptada", RECHAZADA: "Rechazada", CANCELADA: "Cancelada", EXPIRADA: "Expirada" } as Record<string, string>)[invitacion.estado] ?? invitacion.estado}</p>
        <p>Vencimiento: {new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short" }).format(new Date(invitacion.expiraEn))}</p>
        {mensajes[invitacion.estado] && <p>{mensajes[invitacion.estado]}</p>}
        {invitacion.estado === "ACEPTADA" && <p>{esPropietario ? "Esta invitación ya fue aceptada." : cuidado.estado !== "listo" ? "La invitación fue aceptada. Actualizá la bandeja para consultar el acceso actual." : accesoActual ? "La invitación fue aceptada y tenés un acceso compartido activo." : "Esta invitación fue aceptada, pero actualmente no tenés acceso compartido."}</p>}
        {esPropietario && <p>Vos enviaste esta invitación. Solo la cuenta destinataria puede responderla.</p>}
        {puedeResponder && <div className="cuidado-acciones"><button className="secondary-action" disabled={ocupado} onClick={() => setAccion("aceptar")}>Aceptar invitación</button>
          <button className="secondary-action" disabled={ocupado} onClick={() => setAccion("rechazar")}>Rechazar invitación</button></div>}
      </>}
      {errorRespuesta && !otraCuenta && <p className="auth-error" role="alert">{errorRespuesta}</p>}
      {errorCambio && <p role="alert">{errorCambio}</p>}
    </>}
    <button className="secondary-action cuidado-volver" type="button" disabled={ocupado} onClick={cerrar}>Volver a la bandeja</button>
    {accion && invitacion && <ConfirmacionCuidadoDialog seleccion={{ accion, id, nombre: `${invitacion.nombrePropietario} · ${invitacion.perfil}` }} ocupado={ocupado} cerrar={() => setAccion(null)} confirmar={confirmar} />}
  </section>;
}
