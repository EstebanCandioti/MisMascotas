"use client";

import { useEffect, useRef, useState } from "react";
import { descargarHistorialClinico } from "@/features/clinical-events/descargar-historial";
import { ApiError, getApiErrorMessage } from "@/lib/api/api-error";
import type { Pet } from "@/features/pets/types";

type Props = {
  pet: Pet;
  deleting: boolean;
  deleteError: string;
  onClose: () => void;
  onDelete: () => Promise<void>;
};

export function PetDeleteDialog({ pet, deleting, deleteError, onClose, onDelete }: Props) {
  const [descargando, setDescargando] = useState(false);
  const [errorDescarga, setErrorDescarga] = useState("");
  const consultaActual = useRef<AbortController | null>(null);
  const eliminando = useRef(false);

  useEffect(() => () => {
    const consulta = consultaActual.current;
    consultaActual.current = null;
    consulta?.abort();
  }, []);

  const cerrar = () => {
    if (deleting || eliminando.current) return;
    const consulta = consultaActual.current;
    consultaActual.current = null;
    consulta?.abort();
    onClose();
  };

  const descargar = async () => {
    if (consultaActual.current || deleting || eliminando.current) return;
    const consulta = new AbortController();
    consultaActual.current = consulta;
    setDescargando(true);
    setErrorDescarga("");
    try {
      await descargarHistorialClinico(pet.idMascota, pet.nombre, consulta.signal);
    } catch (causa) {
      if (consultaActual.current !== consulta || consulta.signal.aborted) return;
      const sinRegistros = causa instanceof ApiError && causa.status === 409 && causa.code === "HISTORIAL_SIN_REGISTROS";
      setErrorDescarga(sinRegistros ? "Esta mascota no tiene eventos clínicos activos para descargar." : getApiErrorMessage(causa));
    } finally {
      if (consultaActual.current === consulta) {
        consultaActual.current = null;
        setDescargando(false);
      }
    }
  };

  const eliminar = async () => {
    if (consultaActual.current || deleting || eliminando.current) return;
    eliminando.current = true;
    try {
      await onDelete();
    } finally {
      eliminando.current = false;
    }
  };

  return <div className="modal-backdrop" onMouseDown={cerrar}>
    <section className="modal confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-pet-title" aria-busy={descargando || deleting} onMouseDown={(event) => event.stopPropagation()}>
      <header><div><span className="eyebrow">CONFIRMAR ACCIÓN</span><h2 id="delete-pet-title">Eliminar a {pet.nombre}</h2></div></header>
      <p>Esta acción quitará la mascota de tu listado.</p>
      <p>Las personas con las que compartiste esta mascota también perderán el acceso a ella.</p>
      <p>Antes de eliminarla, podés descargar una copia de su historial clínico.</p>
      <div className="pet-delete-download">
        <button className="secondary-action" type="button" onClick={() => void descargar()} disabled={descargando || deleting}>{descargando ? "Generando historial…" : "Descargar historial clínico"}</button>
      </div>
      {descargando && <p role="status">Estamos generando el PDF. Esperá antes de eliminar la mascota.</p>}
      {errorDescarga && <p className="auth-error" role="alert">{errorDescarga}</p>}
      {deleteError && <p className="auth-error" role="alert">{deleteError}</p>}
      <div className="modal-actions">
        <button type="button" onClick={cerrar} disabled={deleting}>Cancelar</button>
        <button className="danger-action" type="button" onClick={() => void eliminar()} disabled={deleting || descargando}>{deleting ? "Eliminando…" : "Eliminar"}</button>
      </div>
    </section>
  </div>;
}
