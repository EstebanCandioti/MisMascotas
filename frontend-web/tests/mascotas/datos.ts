import { vi } from "vitest";
import type { Pet, PetRequest } from "@/features/pets/types";
import type { PetsController } from "@/features/pets/use-pets";
import type { ClinicalEventsController } from "@/features/clinical-events/use-clinical-events";

export const ID_MASCOTA = "11111111-1111-4111-8111-111111111111";
export const ID_OTRA = "22222222-2222-4222-8222-222222222222";
export const ID_PROPIETARIO = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const ID_AJENO = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

export function mascota(cambios: Partial<Pet> = {}): Pet {
  return {
    idMascota: ID_MASCOTA, propietarioId: ID_PROPIETARIO,
    nombre: "Luna", especie: "Gato", raza: null, fechaNacimiento: null,
    fechaAproximada: false, edadValor: null, edadUnidad: null,
    fotoPerfil: null, avatarId: null, pesoActual: null, notas: null,
    creadoEn: "2026-12-01T12:00:00Z", ...cambios,
  };
}

export function solicitud(cambios: Partial<PetRequest> = {}): PetRequest {
  const { cambioImagen, fotoPerfil, ...datos } = cambios;
  const base = {
    nombre: "Luna", especie: "Gato", raza: null, fechaNacimiento: null,
    fechaAproximada: false, edadValor: null, edadUnidad: null,
    pesoActual: null, notas: null, ...datos,
  };
  return cambioImagen ? { ...base, cambioImagen } : { ...base, fotoPerfil: fotoPerfil ?? null };
}

export function controlador(cambios: Partial<PetsController> = {}): PetsController {
  return {
    pets: [], status: "success", error: null,
    reload: vi.fn(async () => {}), loadPet: vi.fn(async () => mascota()),
    refreshPet: vi.fn(async () => mascota()), createPet: vi.fn(async () => mascota()),
    updatePet: vi.fn(async () => mascota()), deletePet: vi.fn(async () => {}), ...cambios,
  };
}

export function controladorClinico(): ClinicalEventsController {
  const fueraDeAlcance = async (): Promise<never> => { throw new Error("No se simula un evento clínico en Mascotas"); };
  return {
    events: [], status: "success", error: null, reload: vi.fn(async () => {}),
    listEventsByPet: vi.fn(async () => []), createEvent: fueraDeAlcance,
    getEvent: fueraDeAlcance, updateEvent: fueraDeAlcance, deleteEvent: vi.fn(async () => {}),
  };
}

export function diferida<T>() {
  let resolver!: (valor: T) => void;
  let rechazar!: (error: Error) => void;
  const promesa = new Promise<T>((resolve, reject) => { resolver = resolve; rechazar = reject; });
  return { promesa, resolver, rechazar };
}
