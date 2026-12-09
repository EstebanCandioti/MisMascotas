"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from "react";
import { consultarCuidadoCompartido } from "./api";
import type { AccesoDetalle, Bandeja } from "./tipos";
import { normalizeApiError, type ApiError } from "@/lib/api/api-error";
import { observarRechazosAcceso } from "@/lib/api/rechazos-acceso";

type EstadoVinculos = "cargando" | "listo" | "error";
export type CuidadoCompartido = {
  estado: EstadoVinculos; vinculos: readonly AccesoDetalle[]; error: ApiError | null;
  consultado: boolean; revision: number; revisionMascotas: number; bandeja: Bandeja | null; cupoActualizado: boolean; actualizacionSilenciosa: boolean;
  recargar: () => Promise<void>;
  confirmarCambio: (actualizar: (bandeja: Bandeja) => Bandeja, opciones?: { recargarMascotas: boolean }) => void;
};
const Contexto = createContext<CuidadoCompartido | null>(null);

export function CuidadoCompartidoProvider({ usuarioId, ruta, children }: PropsWithChildren<{ usuarioId: string; ruta: string }>) {
  // Una nueva identidad obtiene un árbol y una consulta completamente independientes.
  return <VinculosDeUsuario key={usuarioId} usuarioId={usuarioId} ruta={ruta}>{children}</VinculosDeUsuario>;
}
function VinculosDeUsuario({ usuarioId, ruta, children }: PropsWithChildren<{ usuarioId: string; ruta: string }>) {
  const [datos, setDatos] = useState<Omit<CuidadoCompartido, "recargar" | "confirmarCambio">>({ estado: "cargando", vinculos: [], error: null, consultado: false, revision: 0, revisionMascotas: 0, bandeja: null, cupoActualizado: false, actualizacionSilenciosa: false });
  const montado = useRef(false);
  const generacion = useRef(0);
  const enCurso = useRef<Promise<void> | null>(null);
  const recargar = useCallback((): Promise<void> => {
    if (!montado.current) return Promise.resolve();
    if (enCurso.current) return enCurso.current;
    const ciclo = generacion.current;
    setDatos((previo) => ({ ...previo, estado: "cargando", error: null }));
    const tarea = Promise.resolve().then(async () => {
      if (!montado.current || ciclo !== generacion.current) return;
      try {
        const bandeja = await consultarCuidadoCompartido();
        if (!montado.current || ciclo !== generacion.current) return;
        const vinculos = bandeja.cuidadosRecibidos.filter((v) => v.activo && v.invitadoId === usuarioId);
        setDatos((previo) => ({ estado: "listo", vinculos, error: null, consultado: true, revision: previo.revision + 1, revisionMascotas: previo.revisionMascotas, bandeja, cupoActualizado: true, actualizacionSilenciosa: false }));
      } catch (causa) {
        if (montado.current && ciclo === generacion.current) setDatos((previo) => ({ ...previo, estado: "error", error: normalizeApiError(causa) }));
      }
    });
    const operacion = tarea.finally(() => { if (enCurso.current === operacion) enCurso.current = null; });
    enCurso.current = operacion;
    return operacion;
  }, [usuarioId]);

  const confirmarCambio = useCallback((actualizar: (bandeja: Bandeja) => Bandeja, opciones?: { recargarMascotas: boolean }) => {
    if (!montado.current) return;
    // Una lectura anterior a la escritura no puede sobrescribir su resultado.
    generacion.current += 1;
    enCurso.current = null;
    setDatos((previo) => {
      const bandeja = previo.bandeja ? actualizar(previo.bandeja) : null;
      return { ...previo, bandeja, revisionMascotas: previo.revisionMascotas + (opciones?.recargarMascotas ? 1 : 0), cupoActualizado: false, actualizacionSilenciosa: true,
        vinculos: bandeja ? bandeja.cuidadosRecibidos.filter((v) => v.activo && v.invitadoId === usuarioId) : previo.vinculos };
    });
    void recargar();
  }, [recargar, usuarioId]);

  useEffect(() => {
    montado.current = true;
    const foco = () => { if (document.visibilityState !== "hidden") void recargar(); };
    window.addEventListener("focus", foco);
    document.addEventListener("visibilitychange", foco);
    const desuscribir = observarRechazosAcceso(() => { void recargar(); });
    return () => {
      montado.current = false;
      generacion.current += 1;
      enCurso.current = null;
      window.removeEventListener("focus", foco);
      document.removeEventListener("visibilitychange", foco);
      desuscribir();
    };
  }, [recargar]);
  useEffect(() => { void recargar(); }, [ruta, recargar]);
  const valor = useMemo(() => ({ ...datos, recargar, confirmarCambio }), [datos, recargar, confirmarCambio]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}
export function useCuidadoCompartido(): CuidadoCompartido {
  const valor = useContext(Contexto);
  if (!valor) throw new Error("useCuidadoCompartido debe utilizarse dentro de CuidadoCompartidoProvider");
  return valor;
}
