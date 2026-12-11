import type { Album, AlbumRequest, AlbumEditRequest } from "@/features/albums/types";
import { apiRequest } from "@/lib/api/api-client";

export function listAlbumsByPet(petId: string): Promise<Album[]> {
  return apiRequest(`/mascotas/${encodeURIComponent(petId)}/albumes`, { authenticated: true });
}

export function listAlbums(signal?: AbortSignal): Promise<Album[]> {
  return apiRequest("/albumes", { authenticated: true, ...(signal ? { signal } : {}) });
}

export function getAlbum(id: string, signal?: AbortSignal): Promise<Album> {
  return apiRequest(`/albumes/${encodeURIComponent(id)}`, { authenticated: true, ...(signal ? { signal } : {}) });
}

export function createAlbum(request: AlbumRequest): Promise<Album> {
  return apiRequest("/albumes", {
    method: "POST",
    body: request,
    authenticated: true,
  });
}

export function updateAlbum(id: string, request: AlbumEditRequest): Promise<Album> {
  return apiRequest(`/albumes/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: { nombre: request.nombre, descripcion: request.descripcion },
    authenticated: true,
  });
}

export function deleteAlbum(id: string): Promise<void> {
  return apiRequest(`/albumes/${encodeURIComponent(id)}`, {
    method: "DELETE",
    authenticated: true,
  });
}
