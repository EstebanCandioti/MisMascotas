export type Pet = {
  idMascota: string;
  propietarioId: string;
  nombre: string;
  especie: string;
  raza: string | null;
  fechaNacimiento: string | null;
  fechaAproximada: boolean;
  edadValor: number | null;
  edadUnidad: string | null;
  fotoPerfil: string | null;
  avatarId: string | null;
  pesoActual: number | null;
  notas: string | null;
  creadoEn: string;
};

/** La intención viaja en el pedido; el servidor guarda solo avatarId y fotoPerfil. */
export type CambioImagen =
  | { tipo: "avatar"; avatarId: string }
  | { tipo: "foto"; url: string }
  | { tipo: "quitar" };

type DatosMascotaRequest = {
  nombre: string;
  especie: string;
  raza: string | null;
  fechaNacimiento: string | null;
  fechaAproximada: boolean;
  edadValor: number | null;
  edadUnidad: "dias" | "semanas" | "meses" | "anios" | null;
  pesoActual: number | null;
  notas: string | null;
};

/** La segunda variante conserva compatibilidad para consumidores anteriores, no para el formulario nuevo. */
export type PetRequest = DatosMascotaRequest & (
  | { cambioImagen?: CambioImagen; fotoPerfil?: never }
  | { /** @deprecated Usar cambioImagen. */ fotoPerfil?: string | null; cambioImagen?: never }
);

export type PetsStatus = "idle" | "loading" | "success" | "error";
