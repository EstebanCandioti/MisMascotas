"use client";

import { useId } from "react";
import { AVATARES_MASCOTAS } from "./avatar-catalog";
import { PetAvatar } from "./pet-presentation";
import type { CambioImagen } from "./types";

type PetImageSelectorProps = {
  seleccion: CambioImagen;
  onChange: (seleccion: CambioImagen) => void;
  puedeEditar: boolean;
  puedeCambiarFoto: boolean;
  guardando: boolean;
  fotoInicial: string | null;
  especie: string;
};

export function PetImageSelector({ seleccion, onChange, puedeEditar, puedeCambiarFoto,
  guardando, fotoInicial, especie }: PetImageSelectorProps) {
  const id = useId();
  const nombreGrupo = `${id}-imagen`;
  const bloqueado = !puedeEditar || guardando;
  return (
    <fieldset className="pet-image-selector" disabled={bloqueado} aria-describedby={`${id}-ayuda`}>
      <legend>Imagen de tu mascota</legend>
      <div className="pet-image-preview">
        <PetAvatar size="lg" pet={{ nombre: "Vista previa", especie,
          fotoPerfil: seleccion.tipo === "foto" ? seleccion.url : null,
          avatarId: seleccion.tipo === "avatar" ? seleccion.avatarId : null }} />
        <p id={`${id}-ayuda`} className="form-hint">
          Los avatares son gratuitos. Elegir uno reemplaza la foto anterior al guardar.
        </p>
      </div>
      <div className="pet-avatar-options">
        {AVATARES_MASCOTAS.map((avatar) => (
          <label className="pet-avatar-option" key={avatar.id}>
            <input type="radio" name={nombreGrupo} value={avatar.id}
              checked={seleccion.tipo === "avatar" && seleccion.avatarId === avatar.id}
              onChange={() => onChange({ tipo: "avatar", avatarId: avatar.id })} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={avatar.recurso} alt="" width={64} height={64} />
            <span>{avatar.nombre}</span>
          </label>
        ))}
      </div>
      <label className="pet-image-mode">
        <input type="radio" name={nombreGrupo} value="sin-imagen" checked={seleccion.tipo === "quitar"}
          onChange={() => onChange({ tipo: "quitar" })} />
        Usar imagen genérica
      </label>
      <label className="pet-image-mode">
        <input type="radio" name={nombreGrupo} value="foto" checked={seleccion.tipo === "foto"}
          disabled={(!puedeCambiarFoto && !fotoInicial) || guardando}
          onChange={() => onChange({ tipo: "foto", url: fotoInicial ?? "" })} />
        {puedeCambiarFoto ? "Foto personalizada · Premium" : fotoInicial ? "Conservar foto actual" : "Foto personalizada · Premium"}
      </label>
      <label>Foto de perfil (URL)
        <input name="fotoPerfil" type="url" maxLength={255}
          value={seleccion.tipo === "foto" ? seleccion.url : ""}
          onChange={(event) => onChange({ tipo: "foto", url: event.target.value })}
          required={seleccion.tipo === "foto" && puedeCambiarFoto}
          disabled={!puedeCambiarFoto || guardando}
          aria-describedby={`${id}-premium`} placeholder="https://…" />
      </label>
      <p id={`${id}-premium`} className="form-hint">
        {puedeCambiarFoto
          ? "Tu plan Premium permite agregar o cambiar la foto. La foto reemplaza el avatar al guardar."
          : "Agregar o cambiar una foto requiere Premium del propietario. Podés conservarla, quitarla o elegir un avatar gratuito."}
      </p>
      {seleccion.tipo !== "quitar" && (
        <button type="button" onClick={() => onChange({ tipo: "quitar" })} disabled={bloqueado}>
          {seleccion.tipo === "foto" ? "Quitar foto" : "Quitar avatar"}
        </button>
      )}
    </fieldset>
  );
}
