/** Distingue mascotas homónimas conservando el identificador de cada asociación. */
export function etiquetarMascotas<T extends { mascotaId: string; nombreMascota: string }>(mascotas: readonly T[]) {
  const cantidades = new Map<string, number>();
  for (const mascota of mascotas) cantidades.set(mascota.nombreMascota, (cantidades.get(mascota.nombreMascota) ?? 0) + 1);
  return mascotas.map((mascota) => ({ ...mascota, etiqueta: (cantidades.get(mascota.nombreMascota) ?? 0) > 1
    ? `${mascota.nombreMascota} (${mascota.mascotaId})` : mascota.nombreMascota }));
}
