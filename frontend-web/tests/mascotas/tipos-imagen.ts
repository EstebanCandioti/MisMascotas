import type { CambioImagen, Pet, PetRequest } from "@/features/pets/types";

/** Estos ejemplos se verifican al compilar; no se ejecutan como pruebas de runtime. */
export function comprobarTiposDeImagen(base: Omit<PetRequest, "cambioImagen" | "fotoPerfil">, sinAvatar: Omit<Pet, "avatarId">) {
  const imagen = (valor: CambioImagen) => valor;
  const pedido = (valor: PetRequest) => valor;
  imagen({ tipo: "avatar", avatarId: "gato-gris" }); imagen({ tipo: "foto", url: "https://ejemplo.test/a.png" }); imagen({ tipo: "quitar" });
  pedido(base); pedido({ ...base, cambioImagen: { tipo: "quitar" } });
  // @ts-expect-error El avatar exige ID.
  imagen({ tipo: "avatar" });
  // @ts-expect-error La foto exige URL.
  imagen({ tipo: "foto" });
  // @ts-expect-error Quitar no admite URL.
  imagen({ tipo: "quitar", url: "https://ejemplo.test/a.png" });
  // @ts-expect-error Avatar no admite una foto simultánea.
  imagen({ tipo: "avatar", avatarId: "gato-gris", url: "https://ejemplo.test/a.png" });
  // @ts-expect-error Solo hay tres tipos de intención.
  imagen({ tipo: "otra" });
  // @ts-expect-error null no equivale a omitir la intención.
  pedido({ ...base, cambioImagen: null });
  // @ts-expect-error Los contratos no se combinan, tampoco con null.
  pedido({ ...base, cambioImagen: { tipo: "quitar" }, fotoPerfil: null });
  // @ts-expect-error La escritura del avatar no está en la raíz.
  pedido({ ...base, avatarId: "gato-gris" });
  // @ts-expect-error Con exactOptionalPropertyTypes, omitir no es undefined explícito.
  pedido({ ...base, cambioImagen: undefined });
  // @ts-expect-error El ID del avatar no puede ser null.
  imagen({ tipo: "avatar", avatarId: null });
  // @ts-expect-error La URL no puede ser null.
  imagen({ tipo: "foto", url: null });
  // @ts-expect-error La intención completa tampoco puede ser null.
  imagen(null);
  // @ts-expect-error Quitar no puede seleccionar un avatar.
  imagen({ tipo: "quitar", avatarId: "gato-gris" });
  // @ts-expect-error Foto y avatar no pueden coexistir en la misma intención.
  imagen({ tipo: "foto", url: "https://ejemplo.test/a.png", avatarId: "gato-gris" });
  const respuesta = (valor: Pet) => valor;
  // @ts-expect-error avatarId es obligatorio y nullable en la respuesta.
  respuesta(sinAvatar);
  respuesta({ ...sinAvatar, avatarId: null });
  respuesta({ ...sinAvatar, avatarId: "gato-gris" });
}
