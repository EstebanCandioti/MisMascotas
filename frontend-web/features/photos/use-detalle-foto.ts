"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getPhoto } from "@/features/photos/api";
import type { Photo } from "@/features/photos/types";
import { ApiError, getApiErrorMessage } from "@/lib/api/api-error";

type EstadoDetalle = { albumId: string; foto: Photo | null; cargando: boolean; error: string };
type ConsultaDetalle = { albumId: string; fotoId: string; controlador: AbortController };
const detalleCerrado: EstadoDetalle = { albumId: "", foto: null, cargando: false, error: "" };

/** Solo administra lectura del visor. No guarda ni elimina fotos. */
export function useDetalleFoto(albumId: string, accesoRevocado = false) {
  const [estado, setEstado] = useState<EstadoDetalle>(detalleCerrado);
  const consultaActual = useRef<ConsultaDetalle | null>(null);

  const invalidarLectura = useCallback(() => {
    const anterior = consultaActual.current;
    // Invalidar primero: el rechazo causado por abortar tampoco pertenece al visor actual.
    consultaActual.current = null;
    anterior?.controlador.abort();
  }, []);

  const cerrar = useCallback(() => {
    invalidarLectura();
    setEstado(detalleCerrado);
  }, [invalidarLectura]);

  useEffect(() => {
    // El visor no debe reaparecer al volver a un álbum visitado antes.
    cerrar();
    return invalidarLectura;
  }, [albumId, accesoRevocado, cerrar, invalidarLectura]);

  const abrir = useCallback(async (foto: Photo) => {
    if (accesoRevocado) return;
    invalidarLectura();
    const consulta: ConsultaDetalle = { albumId, fotoId: foto.idFoto, controlador: new AbortController() };
    consultaActual.current = consulta;
    setEstado({ albumId, foto, cargando: true, error: "" });
    // La identidad protege incluso si el transporte ya resolvió o ignora el aborto.
    const sigueVigente = () => consultaActual.current === consulta && !consulta.controlador.signal.aborted;
    try {
      const detalle = await getPhoto(foto.idFoto, consulta.controlador.signal);
      if (!sigueVigente()) return;
      setEstado({ albumId, foto: detalle, cargando: false, error: "" });
    } catch (causa) {
      if (!sigueVigente()) return;
      const retirarDetalle = causa instanceof ApiError && (causa.status === 403 || causa.status === 404);
      setEstado((previo) => ({ ...previo, foto: retirarDetalle ? null : previo.foto, error: getApiErrorMessage(causa) }));
    } finally {
      if (sigueVigente()) {
        setEstado((previo) => ({ ...previo, cargando: false }));
        consultaActual.current = null;
      }
    }
  }, [albumId, accesoRevocado, invalidarLectura]);

  // Al cambiar de recurso se oculta inmediatamente el estado del álbum anterior.
  const visible = estado.albumId === albumId && !accesoRevocado ? estado : detalleCerrado;
  return { foto: visible.foto, cargando: visible.cargando, error: visible.error, abrir, cerrar };
}
