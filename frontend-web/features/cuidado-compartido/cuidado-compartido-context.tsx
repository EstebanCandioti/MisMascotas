"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from "react";
import { consultarCuidadoCompartido } from "./api";
import type { AccesoDetalle } from "./tipos";
import { normalizeApiError, type ApiError } from "@/lib/api/api-error";
import { observarRechazosAcceso } from "@/lib/api/rechazos-acceso";

type EstadoVinculos = "cargando" | "listo" | "error";
export type CuidadoCompartido = {
  estado: EstadoVinculos; vinculos: readonly AccesoDetalle[]; error: ApiError | null;
  consultado: boolean; revision: number; recargar: () => Promise<void>;
};
const Contexto = createContext<CuidadoCompartido | null>(null);

export function CuidadoCompartidoProvider({ usuarioId, ruta, children }: PropsWithChildren<{ usuarioId: string; ruta: string }>) {
  // Una nueva identidad obtiene un árbol y una consulta completamente independientes.
  return <VinculosDeUsuario key={usuarioId} usuarioId={usuarioId} ruta={ruta}>{children}</VinculosDeUsuario>;
}
function VinculosDeUsuario({ usuarioId, ruta, children }: PropsWithChildren<{ usuarioId: string; ruta: string }>) {
  const [datos, setDatos] = useState<Omit<CuidadoCompartido, "recargar">>({ estado: "cargando", vinculos: [], error: null, consultado: false, revision: 0 });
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
        setDatos((previo) => ({ estado: "listo", vinculos, error: null, consultado: true, revision: previo.revision + 1 }));
      } catch (causa) {
        if (montado.current && ciclo === generacion.current) setDatos((previo) => ({ ...previo, estado: "error", error: normalizeApiError(causa) }));
      }
    });
    const operacion = tarea.finally(() => { if (enCurso.current === operacion) enCurso.current = null; });
    enCurso.current = operacion;
    return operacion;
  }, [usuarioId]);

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
  const valor = useMemo(() => ({ ...datos, recargar }), [datos, recargar]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}
export function useCuidadoCompartido(): CuidadoCompartido {
  const valor = useContext(Contexto);
  if (!valor) throw new Error("useCuidadoCompartido debe utilizarse dentro de CuidadoCompartidoProvider");
  return valor;
}
