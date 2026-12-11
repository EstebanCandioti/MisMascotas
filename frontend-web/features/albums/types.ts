export type AlbumMascota = {
  mascotaId: string;
  nombreMascota: string;
  mascotaEliminada: boolean;
};

export type Album = {
  idAlbum: string;
  nombre: string;
  descripcion: string | null;
  /** Campo de compatibilidad; las asociaciones se consultan en mascotas. */
  mascotaId: string;
  creadoPorId: string | null;
  creadoEn: string;
  cantidadFotos: number;
  nombreMascota: string;
  mascotaEliminada: boolean;
  propietarioId: string;
  mascotas: AlbumMascota[];
};

export type AlbumRequest = {
  nombre: string;
  descripcion: string | null;
  mascotaIds: string[];
};

export type AlbumEditRequest = {
  nombre: string;
  descripcion: string | null;
};

export type AlbumsStatus = "idle" | "loading" | "success" | "error";
