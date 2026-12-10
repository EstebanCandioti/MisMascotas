"use client";

import { useEffect, useRef, useState } from "react";
import * as api from "./api";
import { useCuidadoCompartido } from "./cuidado-compartido-context";
import type { Bandeja, InvitacionDetalle, NuevaInvitacion } from "./tipos";

export type AccionCuidado = "aceptar" | "rechazar" | "cancelar" | "quitar" | "salir";
const reemplazar = (lista: InvitacionDetalle[], invitacion: InvitacionDetalle) =>
  [...lista.filter((i) => i.idInvitacion !== invitacion.idInvitacion), invitacion];

export function useGestionCuidado() {
  const cuidado = useCuidadoCompartido();
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const enCurso = useRef(false);
  const montado = useRef(false);
  useEffect(() => { montado.current = true; return () => { montado.current = false; }; }, []);

  async function ejecutar(operacion: () => Promise<(bandeja: Bandeja) => Bandeja>, mensaje: string, recargarMascotas = false) {
    if (enCurso.current) return false;
    enCurso.current = true;
    setOcupado(true);
    setAviso("");
    try {
      const actualizar = await operacion();
      // El contexto también comprueba su identidad y montaje antes de aplicar cambios.
      cuidado.confirmarCambio(actualizar, { recargarMascotas });
      if (montado.current) setAviso(mensaje);
      return true;
    } finally {
      enCurso.current = false;
      if (montado.current) setOcupado(false);
    }
  }

  const puedeInvitar = cuidado.estado === "listo" && cuidado.cupoActualizado
    && cuidado.bandeja !== null && cuidado.bandeja.cupo.disponibles !== 0;

  async function invitar(solicitud: NuevaInvitacion) {
    if (!puedeInvitar) throw new Error("Actualizá el cupo antes de enviar otra invitación. Si está completo, necesitás liberar un lugar.");
    return ejecutar(async () => {
      const invitacion = await api.enviarInvitacion(solicitud);
      return (bandeja) => ({ ...bandeja, invitacionesEnviadas: reemplazar(bandeja.invitacionesEnviadas, invitacion) });
    }, "Invitación enviada");
  }

  async function administrar(accion: AccionCuidado, id: string) {
    return ejecutar(async () => {
      if (accion === "aceptar") {
        const { invitacion, acceso } = await api.aceptarInvitacion(id);
        return (bandeja) => ({ ...bandeja, invitacionesRecibidas: reemplazar(bandeja.invitacionesRecibidas, invitacion),
          cuidadosRecibidos: [...bandeja.cuidadosRecibidos.filter((v) => v.idAcceso !== acceso.idAcceso), ...(acceso.activo ? [acceso] : [])] });
      }
      if (accion === "rechazar" || accion === "cancelar") {
        const invitacion = await (accion === "rechazar" ? api.rechazarInvitacion(id) : api.cancelarInvitacion(id));
        const campo = accion === "rechazar" ? "invitacionesRecibidas" : "invitacionesEnviadas";
        return (bandeja) => ({ ...bandeja, [campo]: reemplazar(bandeja[campo], invitacion) });
      }
      const acceso = await (accion === "quitar" ? api.quitarAcceso(id) : api.salirDelCuidado(id));
      const campo = accion === "quitar" ? "accesosOtorgados" : "cuidadosRecibidos";
      return (bandeja) => ({ ...bandeja, [campo]: bandeja[campo].filter((v) => v.idAcceso !== acceso.idAcceso) });
    }, { aceptar: "Invitación aceptada", rechazar: "Invitación rechazada", cancelar: "Invitación cancelada",
      quitar: "Acceso retirado", salir: "Dejaste de participar en este cuidado" }[accion], accion === "aceptar" || accion === "rechazar");
  }

  return { cuidado, ocupado, aviso, puedeInvitar, invitar, administrar };
}
