"use client";

import { type CSSProperties, useState } from "react";

import { buscarAvatar } from "./avatar-catalog";

import type { Pet } from "@/features/pets/types";

const speciesEmoji: Record<string, string> = {
  perro: "🐶",
  gato: "🐱",
  ave: "🐦",
  conejo: "🐰",
};

const speciesColor: Record<string, string> = {
  perro: "#f2d5a0",
  gato: "#d9cdfc",
  ave: "#c9e5f3",
  conejo: "#d7ecc8",
};

function normalizedSpecies(pet: Pick<Pet, "especie">): string {
  return pet.especie.trim().toLocaleLowerCase("es");
}

type DatosImagen = Pick<Pet, "nombre" | "especie" | "fotoPerfil" | "avatarId">;

function ImagenConRespaldo({ origen, respaldo }: { origen: string | undefined; respaldo: string }) {
  const [fallo, setFallo] = useState(false);
  if (!origen || fallo) return <span aria-hidden="true">{respaldo}</span>;
  // Las fotos pueden pertenecer a distintos dominios. El fallback no vuelve a intentar la misma URL.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={origen} alt="" onError={() => setFallo(true)} />;
}

export function PetAvatar({ pet, size = "md" }: { pet: DatosImagen; size?: "sm" | "md" | "lg" }) {
  const species = normalizedSpecies(pet);
  const style = { background: speciesColor[species] ?? "#eee9ff" } satisfies CSSProperties;

  return (
    <div className={`pet-avatar ${size}`} style={style} aria-label={`${pet.nombre}, ${pet.especie}`}>
      <ImagenConRespaldo
        key={pet.fotoPerfil || pet.avatarId || "generico"}
        origen={pet.fotoPerfil || buscarAvatar(pet.avatarId)?.recurso}
        respaldo={speciesEmoji[species] ?? "🐾"}
      />
    </div>
  );
}

export function petAgeLabel(pet: Pet): string | null {
  if (pet.edadValor !== null && pet.edadUnidad) {
    const units: Record<string, [string, string]> = {
      dias: ["día", "días"],
      semanas: ["semana", "semanas"],
      meses: ["mes", "meses"],
      anios: ["año", "años"],
    };
    const unit = units[pet.edadUnidad];
    return unit ? `${pet.edadValor} ${pet.edadValor === 1 ? unit[0] : unit[1]}` : null;
  }

  if (!pet.fechaNacimiento) return null;
  const birthDate = new Date(`${pet.fechaNacimiento}T00:00:00`);
  if (Number.isNaN(birthDate.getTime())) return null;
  const today = new Date();
  let years = today.getFullYear() - birthDate.getFullYear();
  const beforeBirthday = today.getMonth() < birthDate.getMonth()
    || (today.getMonth() === birthDate.getMonth() && today.getDate() < birthDate.getDate());
  if (beforeBirthday) years -= 1;
  return years === 0 ? "Menos de 1 año" : `${years} ${years === 1 ? "año" : "años"}`;
}

export function petSummary(pet: Pet): string {
  return [pet.raza, pet.especie, petAgeLabel(pet)].filter(Boolean).join(" · ");
}
