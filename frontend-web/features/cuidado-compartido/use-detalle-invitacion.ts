"use client";

import { useCallback, useEffect, useState } from "react";
import { normalizeApiError, type ApiError } from "@/lib/api/api-error";
import { esIdInvitacion } from "@/lib/auth/navegacion-auth";
import { consultarInvitacion } from "./api";
import type { InvitacionDetalle } from "./tipos";

type Detalle = { estado: "cargando" | "listo" | "error"; invitacion: InvitacionDetalle | null; error: ApiError | null };
export function useDetalleInvitacion(id: string) {
  const [revision, setRevision] = useState(0);
  const [detalle, setDetalle] = useState<Detalle>({ estado: "cargando", invitacion: null, error: null });
  const recargar = useCallback(() => setRevision((anterior) => anterior + 1), []);
  useEffect(() => {
    if (!esIdInvitacion(id)) return;
    const consulta = new AbortController();
    setDetalle((anterior) => ({ ...anterior, estado: "cargando", error: null }));
    void consultarInvitacion(id, consulta.signal).then((invitacion) => {
      if (!consulta.signal.aborted) setDetalle({ estado: "listo", invitacion, error: null });
    }).catch((causa: unknown) => {
      if (!consulta.signal.aborted) setDetalle({ estado: "error", invitacion: null, error: normalizeApiError(causa) });
    });
    return () => consulta.abort();
  }, [id, revision]);
  return { ...detalle, recargar, idValido: esIdInvitacion(id) };
}
