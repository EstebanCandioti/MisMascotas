import type { CambioImagen, Pet } from "./types";

export function imagenDeMascota(pet?: Pick<Pet, "fotoPerfil" | "avatarId">): CambioImagen {
  if (pet?.fotoPerfil) return { tipo: "foto", url: pet.fotoPerfil };
  if (pet?.avatarId) return { tipo: "avatar", avatarId: pet.avatarId };
  return { tipo: "quitar" };
}

export function mismaImagen(primera: CambioImagen, segunda: CambioImagen): boolean {
  if (primera.tipo !== segunda.tipo) return false;
  if (primera.tipo === "avatar" && segunda.tipo === "avatar") return primera.avatarId === segunda.avatarId;
  if (primera.tipo === "foto" && segunda.tipo === "foto") return primera.url === segunda.url;
  return true;
}

/** Omitir la intención preserva lo guardado, incluso si una foto histórica no tiene formato actual. */
export function cambioDeImagen(seleccion: CambioImagen, original: CambioImagen): CambioImagen | undefined {
  if (mismaImagen(seleccion, original)) return undefined;
  const normalizada = seleccion.tipo === "foto" ? { ...seleccion, url: seleccion.url.trim() } : seleccion;
  return mismaImagen(normalizada, original) ? undefined : normalizada;
}
