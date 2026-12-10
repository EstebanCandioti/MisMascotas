"use client";

import { useState } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { DetalleInvitacion } from "@/features/cuidado-compartido/detalle-invitacion";
import { Header } from "@/components/layout/app-navigation";
import { InvitacionFormDialog } from "@/features/cuidado-compartido/invitacion-form-dialog";
import { ConfirmacionCuidadoDialog, type ConfirmacionCuidado } from "@/features/cuidado-compartido/confirmacion-cuidado-dialog";
import { useGestionCuidado } from "@/features/cuidado-compartido/use-gestion-cuidado";
import type { InvitacionDetalle } from "@/features/cuidado-compartido/tipos";

const estados: Record<string, string> = { PENDIENTE: "Pendiente", ACEPTADA: "Aceptada", RECHAZADA: "Rechazada", CANCELADA: "Cancelada", EXPIRADA: "Expirada" };
function vencimiento(fecha: string) {
  const instante = new Date(fecha);
  return Number.isNaN(instante.getTime()) ? "Fecha no disponible" : new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short" }).format(instante);
}
function DatosInvitacion({ invitacion }: { invitacion: InvitacionDetalle }) {
  return <><span className="cuidado-perfil">{invitacion.perfil}</span><span className="cuidado-estado">{estados[invitacion.estado] ?? invitacion.estado}</span>
    <small>Vence: {vencimiento(invitacion.expiraEn)}</small></>;
}
export function SharedView({ invitacionId = null, cerrarInvitacion = () => {} }: { invitacionId?: string | null; cerrarInvitacion?: () => void }) {
  const { user } = useAuth();
  const gestion = useGestionCuidado();
  const { cuidado, ocupado, aviso, puedeInvitar } = gestion;
  const [invitando, setInvitando] = useState(false);
  const [seleccion, setSeleccion] = useState<ConfirmacionCuidado | null>(null);
  const bandeja = cuidado.bandeja;
  const bloqueado = ocupado || cuidado.estado === "cargando";

  return <>
    <Header title="Cuidado compartido" subtitle="Compartí el cuidado y administrá tus accesos" />
    {invitacionId !== null && <DetalleInvitacion key={`${user?.idUsuario}:${invitacionId}`} id={invitacionId} ocupado={ocupado} responder={gestion.administrar} cerrar={cerrarInvitacion} />}
    {aviso && <p className="cuidado-aviso" role="status">{aviso}</p>}
    <div className="cuidado-toolbar"><button className="secondary-action" disabled={bloqueado} onClick={() => void cuidado.recargar()}>
      {cuidado.estado === "cargando" ? "Actualizando…" : "Actualizar"}</button></div>
    {!bandeja && cuidado.estado === "cargando" && <p role="status">Cargando cuidado compartido…</p>}
    {!bandeja && cuidado.estado === "error" && <p className="auth-error" role="alert">{cuidado.error?.message ?? "No pudimos cargar el cuidado compartido."} Podés reintentar con Actualizar.</p>}
    {bandeja && <div className="cuidado-columnas">
      <section className="cuidado-panel" aria-labelledby="cuidados-propios-titulo">
        <h2 id="cuidados-propios-titulo">Personas que cuidan conmigo</h2>
        <p>Compartís el cuidado de tus mascotas. Cada persona participa con el perfil que le otorgás.</p>
        <div className="cuidado-cupo">
          <strong>{bandeja.cupo.limite === null ? "Sin límite de lugares" : `${bandeja.cupo.ocupados} de ${bandeja.cupo.limite} lugares ocupados`}</strong>
          {bandeja.cupo.disponibles !== null && <span>{bandeja.cupo.disponibles} lugares disponibles</span>}
          <small>{bandeja.cupo.accesosActivos} accesos activos · {bandeja.cupo.invitacionesPendientes} invitaciones pendientes vigentes</small>
        </div>
        <button className="secondary-action" disabled={!puedeInvitar || ocupado} aria-describedby="cuidado-ayuda-cupo" onClick={() => setInvitando(true)}>Invitar a alguien</button>
        <p className="form-hint" id="cuidado-ayuda-cupo">{!cuidado.cupoActualizado ? "Actualizá el cupo antes de enviar otra invitación." : bandeja.cupo.disponibles === 0 ? "No quedan lugares disponibles. Quitá un acceso o cancelá una invitación pendiente para liberar un lugar." : "Las invitaciones pendientes vigentes también ocupan lugar."}</p>
        <h3>Personas con acceso</h3>
        {!bandeja.accesosOtorgados.length && <p>Todavía no compartís el cuidado con nadie.</p>}
        <ul className="cuidado-lista">{bandeja.accesosOtorgados.map((acceso) => <li key={acceso.idAcceso}>
          <strong>{acceso.nombreInvitado}</strong><span>{acceso.emailInvitado}</span><span className="cuidado-perfil">{acceso.perfil}</span>
          <button className="secondary-action" disabled={bloqueado} onClick={() => setSeleccion({ accion: "quitar", id: acceso.idAcceso, nombre: acceso.nombreInvitado })}>Quitar acceso</button>
        </li>)}</ul>
        <h3>Invitaciones enviadas</h3>
        {!bandeja.invitacionesEnviadas.length && <p>No enviaste invitaciones.</p>}
        <ul className="cuidado-lista">{bandeja.invitacionesEnviadas.map((invitacion) => <li key={invitacion.idInvitacion}>
          <strong>{invitacion.emailInvitado}</strong><DatosInvitacion invitacion={invitacion} />
          {invitacion.estado === "PENDIENTE" && <button className="secondary-action" disabled={bloqueado} onClick={() => setSeleccion({ accion: "cancelar", id: invitacion.idInvitacion, nombre: invitacion.emailInvitado })}>Cancelar invitación</button>}
        </li>)}</ul>
      </section>
      <section className="cuidado-panel" aria-labelledby="cuidados-recibidos-titulo">
        <h2 id="cuidados-recibidos-titulo">Cuidados que compartieron conmigo</h2>
        <p>Estos cuidados no consumen tus lugares disponibles. Una invitación pendiente todavía no permite acceder a las mascotas.</p>
        <h3>Invitaciones recibidas</h3>
        {!bandeja.invitacionesRecibidas.length && <p>No recibiste invitaciones.</p>}
        <ul className="cuidado-lista">{bandeja.invitacionesRecibidas.map((invitacion) => <li key={invitacion.idInvitacion}>
          <strong>{invitacion.nombrePropietario}</strong><DatosInvitacion invitacion={invitacion} />
          {invitacion.estado === "PENDIENTE" && <div className="cuidado-acciones">
            <button className="secondary-action" disabled={bloqueado} onClick={() => setSeleccion({ accion: "aceptar", id: invitacion.idInvitacion, nombre: `${invitacion.nombrePropietario} · ${invitacion.perfil}` })}>Aceptar</button>
            <button className="secondary-action" disabled={bloqueado} onClick={() => setSeleccion({ accion: "rechazar", id: invitacion.idInvitacion, nombre: invitacion.nombrePropietario })}>Rechazar</button>
          </div>}
        </li>)}</ul>
        <h3>Cuidados aceptados</h3>
        {!bandeja.cuidadosRecibidos.length && <p>No participás en otros cuidados.</p>}
        <ul className="cuidado-lista">{bandeja.cuidadosRecibidos.map((acceso) => <li key={acceso.idAcceso}>
          <strong>{acceso.nombrePropietario}</strong><span className="cuidado-perfil">{acceso.perfil}</span>
          <button className="secondary-action" disabled={bloqueado} onClick={() => setSeleccion({ accion: "salir", id: acceso.idAcceso, nombre: acceso.nombrePropietario })}>Dejar de participar</button>
        </li>)}</ul>
      </section>
    </div>}
    {invitando && <InvitacionFormDialog ocupado={ocupado} habilitado={puedeInvitar} cerrar={() => setInvitando(false)} enviar={gestion.invitar} />}
    {seleccion && <ConfirmacionCuidadoDialog seleccion={seleccion} ocupado={ocupado} cerrar={() => setSeleccion(null)} confirmar={() => gestion.administrar(seleccion.accion, seleccion.id)} />}
  </>;
}
