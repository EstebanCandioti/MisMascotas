import catalogo from "./avatares-mascotas.json";

// Las rutas son propias de la aplicación: nunca se construyen con un ID recibido del servidor.
const recursos: Record<string, string> = {
  "perro-miel": "/avatares/perro-miel.svg",
  "perro-manchas": "/avatares/perro-manchas.svg",
  "gato-gris": "/avatares/gato-gris.svg",
  "gato-rayado": "/avatares/gato-rayado.svg",
  "ave-celeste": "/avatares/ave-celeste.svg",
  "ave-cresta": "/avatares/ave-cresta.svg",
  "conejo-crema": "/avatares/conejo-crema.svg",
  "conejo-oreja-doblada": "/avatares/conejo-oreja-doblada.svg",
};

export const AVATARES_MASCOTAS = catalogo.map((avatar) => ({
  ...avatar,
  recurso: recursos[avatar.id]!,
}));

export function buscarAvatar(id: string | null | undefined) {
  return AVATARES_MASCOTAS.find((avatar) => avatar.id === id);
}
