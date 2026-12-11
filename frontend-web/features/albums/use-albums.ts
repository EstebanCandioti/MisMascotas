"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createAlbum as createAlbumRequest, deleteAlbum as deleteAlbumRequest,
  getAlbum as getAlbumRequest, listAlbums, updateAlbum as updateAlbumRequest } from "./api";
import type { Album, AlbumRequest, AlbumEditRequest, AlbumsStatus } from "./types";
import { type ApiError, normalizeApiError } from "@/lib/api/api-error";

export type AlbumsController = {
  albums: Album[];
  status: AlbumsStatus;
  error: ApiError | null;
  reload: () => Promise<void>;
  getAlbum: (id: string, signal?: AbortSignal) => Promise<Album>;
  createAlbum: (request: AlbumRequest) => Promise<Album>;
  updateAlbum: (id: string, request: AlbumEditRequest) => Promise<Album>;
  deleteAlbum: (id: string) => Promise<void>;
  changePhotoCount: (id: string, delta: number) => void;
};

/** El listado global conserva recuerdos aunque ya no existan mascotas activas. */
export function useAlbums(enabled: boolean, claveAcceso = ""): AlbumsController {
  const [albums, setAlbums] = useState<Album[]>([]);
  const [status, setStatus] = useState<AlbumsStatus>("idle");
  const [error, setError] = useState<ApiError | null>(null);
  const vigente = useRef(false);
  const generacion = useRef(0);
  const cicloAcceso = useRef(0);
  const consulta = useRef<{ abortar: AbortController; promesa: Promise<void> } | null>(null);

  const invalidar = useCallback(() => {
    generacion.current++;
    consulta.current?.abortar.abort();
    consulta.current = null;
  }, []);

  const reload = useCallback((): Promise<void> => {
    if (!vigente.current) return Promise.resolve();
    if (consulta.current) return consulta.current.promesa;
    const ciclo = generacion.current;
    const abortar = new AbortController();
    setStatus("loading");
    setError(null);
    const promesa = (async () => {
      try {
        const resultado = await listAlbums(abortar.signal);
        if (!vigente.current || ciclo !== generacion.current) return;
        // El servidor define también el desempate entre fechas iguales.
        setAlbums(resultado);
        setStatus("success");
      } catch (caught) {
        if (!vigente.current || ciclo !== generacion.current) return;
        setError(normalizeApiError(caught));
        setStatus("error");
      } finally {
        if (ciclo === generacion.current) consulta.current = null;
      }
    })();
    consulta.current = { abortar, promesa };
    return promesa;
  }, []);

  useEffect(() => {
    vigente.current = enabled;
    let activo = true;
    queueMicrotask(() => {
      if (!activo) return;
      if (enabled) void reload();
      else { setAlbums([]); setError(null); setStatus("idle"); }
    });
    const foco = () => { void reload(); };
    const visibilidad = () => { if (document.visibilityState === "visible") foco(); };
    window.addEventListener("focus", foco);
    document.addEventListener("visibilitychange", visibilidad);
    return () => {
      activo = false;
      vigente.current = false;
      cicloAcceso.current++;
      invalidar();
      window.removeEventListener("focus", foco);
      document.removeEventListener("visibilitychange", visibilidad);
    };
  }, [enabled, claveAcceso, reload, invalidar]);

  const refrescarConfirmado = useCallback(async () => {
    invalidar();
    await reload();
  }, [invalidar, reload]);
  const createAlbum = useCallback(async (request: AlbumRequest) => {
    const ciclo = cicloAcceso.current;
    const created = await createAlbumRequest(request);
    if (vigente.current && ciclo === cicloAcceso.current) {
      setAlbums((current) => [created, ...current]);
      await refrescarConfirmado();
    }
    return created;
  }, [refrescarConfirmado]);
  const updateAlbum = useCallback(async (id: string, request: AlbumEditRequest) => {
    const ciclo = cicloAcceso.current;
    const updated = await updateAlbumRequest(id, request);
    if (vigente.current && ciclo === cicloAcceso.current) {
      setAlbums((current) => current.map((album) => album.idAlbum === id ? updated : album));
      await refrescarConfirmado();
    }
    return updated;
  }, [refrescarConfirmado]);
  const deleteAlbum = useCallback(async (id: string) => {
    const ciclo = cicloAcceso.current;
    await deleteAlbumRequest(id);
    if (vigente.current && ciclo === cicloAcceso.current) {
      setAlbums((current) => current.filter((album) => album.idAlbum !== id));
      await refrescarConfirmado();
    }
  }, [refrescarConfirmado]);
  const changePhotoCount = useCallback((id: string, delta: number) => {
    setAlbums((current) => current.map((album) => album.idAlbum === id
      ? { ...album, cantidadFotos: Math.max(0, album.cantidadFotos + delta) } : album));
  }, []);
  // El detalle pertenece a su pantalla: una respuesta tardía no modifica el listado.
  return { albums, status, error, reload, getAlbum: getAlbumRequest, createAlbum, updateAlbum, deleteAlbum, changePhotoCount };
}
