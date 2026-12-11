"use client";

import { type FormEvent, useRef, useState } from "react";

import { etiquetarMascotas } from "./etiquetas-mascotas";
import type { Album, AlbumRequest } from "@/features/albums/types";
import type { Pet } from "@/features/pets/types";
import { getApiErrorMessage } from "@/lib/api/api-error";

type AlbumFormDialogProps = {
  pets: Pet[];
  album?: Album;
  initialPetId?: string;
  onClose: () => void;
  onSave: (request: AlbumRequest) => Promise<void>;
};

export function AlbumFormDialog({ pets, album, initialPetId, onClose, onSave }: AlbumFormDialogProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const editing = Boolean(album);
  const [seleccionadas, setSeleccionadas] = useState<string[]>(() => album
    ? album.mascotas.map((mascota) => mascota.mascotaId)
    : [pets.some((p) => p.idMascota === initialPetId) ? initialPetId! : pets[0]?.idMascota ?? ""].filter(Boolean));
  const enviando = useRef(false);
  const nombresMascotas = useRef(new Map<string, string>());
  for (const pet of pets) nombresMascotas.current.set(pet.idMascota, pet.nombre);
  const opciones = etiquetarMascotas(pets.map((pet) => ({ mascotaId: pet.idMascota, nombreMascota: pet.nombre })));
  const noDisponibles = seleccionadas.filter((id) => !pets.some((pet) => pet.idMascota === id));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (enviando.current) return;
    const values = new FormData(event.currentTarget);
    const nombre = String(values.get("nombre") ?? "");
    const request: AlbumRequest = {
      nombre: nombre.trim(),
      descripcion: String(values.get("descripcion") ?? "").trim() || null,
      mascotaIds: seleccionadas,
    };
    if (!request.nombre || !request.mascotaIds.length || (!album && !request.mascotaIds.every((id) => pets.some((p) => p.idMascota === id)))) {
      setError("Completá el nombre y seleccioná una mascota.");
      return;
    }

    // El contrato cuenta puntos de código, no unidades UTF-16 como maxLength.
    if (Array.from(nombre).length > 150) {
      setError("El nombre del álbum no puede superar los 150 caracteres.");
      return;
    }

    enviando.current = true;
    setSubmitting(true);
    setError("");
    try {
      await onSave(request);
    } catch (caught) {
      setError(getApiErrorMessage(caught));
      enviando.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={() => !submitting && onClose()}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="album-form-title" onMouseDown={(event) => event.stopPropagation()}>
        <header>
          <div>
            <span className="eyebrow">{editing ? "EDITAR ÁLBUM" : "NUEVO ÁLBUM"}</span>
            <h2 id="album-form-title">{editing ? album?.nombre : "Guardar recuerdos"}</h2>
          </div>
        </header>
        <form className="modal-form" onSubmit={(event) => void submit(event)}>
          <fieldset className="album-pets-fieldset" disabled={submitting}>
            <legend>Mascotas del álbum</legend>
            {album ? <>
              {etiquetarMascotas(album.mascotas).map((mascota) => <p key={mascota.mascotaId}>{mascota.etiqueta}{mascota.mascotaEliminada ? " · Recuerdos" : ""}</p>)}
              <p className="form-hint">Las mascotas asociadas no se pueden cambiar.</p>
            </> : opciones.map((pet) => <label className="pet-checkbox-row" key={pet.mascotaId}>
              <input type="checkbox" name="mascotaIds" value={pet.mascotaId} checked={seleccionadas.includes(pet.mascotaId)}
                onChange={(event) => setSeleccionadas((actuales) => event.target.checked ? [...actuales, pet.mascotaId] : actuales.filter((id) => id !== pet.mascotaId))} />
              {pet.etiqueta}
            </label>)}
            {!album && noDisponibles.map((id) => <label className="pet-checkbox-row" key={id}>
              <input type="checkbox" checked onChange={() => setSeleccionadas((actuales) => actuales.filter((actual) => actual !== id))} />
              {nombresMascotas.current.get(id) ?? "Mascota seleccionada"} · No disponible
            </label>)}
            {!album && <p className="form-hint">Elegí una o varias mascotas propias. La selección queda fija al crear el álbum.</p>}
          </fieldset>
          <label>Nombre
            <input name="nombre" defaultValue={album?.nombre ?? ""} disabled={submitting} required autoFocus />
          </label>
          <label>Descripción
            <textarea name="descripcion" defaultValue={album?.descripcion ?? ""} rows={4} disabled={submitting} />
          </label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <div className="modal-actions">
            <button type="button" onClick={onClose} disabled={submitting}>Cancelar</button>
            <button type="submit" disabled={submitting}>{submitting ? "Guardando…" : editing ? "Guardar cambios" : "Crear álbum"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
