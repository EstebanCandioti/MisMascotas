import type { Album } from "@/features/albums/types";
import type { ClinicalEventResponse } from "@/features/clinical-events/types";
import type { Photo } from "@/features/photos/types";
import type { ReminderResponse } from "@/features/reminders/types";
export { mascota, ID_MASCOTA } from "../mascotas/datos";
export const ID = "00000000-0000-4000-8000-000000000002";
export const AHORA = "2026-12-05T18:00:00.000Z";
export const album: Album = { idAlbum: ID, nombre: "Recuerdos 🐾", descripcion: null, mascotaId: ID, creadoPorId: null, creadoEn: AHORA, cantidadFotos: 0, nombreMascota: "Luna", mascotaEliminada: false, propietarioId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", mascotas: [{ mascotaId: ID, nombreMascota: "Luna", mascotaEliminada: false }] };
export const foto: Photo = { idFoto: ID, albumId: ID, urlArchivo: "https://imagenes.test/a.jpg?x=1&y=2", formato: null, subidaPorId: null, creadoEn: AHORA };
export const evento: ClinicalEventResponse = { idEvento: ID, mascotaId: ID, registradoPorId: ID, registradoPorNombre: null,
  tipo: "PESO", fecha: AHORA, nombre: null, dosis: null, valorPeso: 0.01, motivo: null, diagnostico: null, observaciones: null, creadoEn: AHORA };
export const recordatorio: ReminderResponse = { idRecordatorio: ID, mascotaId: ID, titulo: "Medicación 🐾", tipo: "MEDICACION",
  fechaHoraInicio: AHORA, modalidad: "unica", intervaloValor: null, intervaloUnidad: null, diaSemana: null, fechaFin: null,
  creadoPorId: ID, creadoEn: AHORA, confirmadoPorId: null, confirmadoEn: null, estado: "ACTIVO", situacionTemporal: "PENDIENTE", puedeConfirmar: true };
