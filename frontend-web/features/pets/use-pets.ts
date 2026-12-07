"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  createPet as createPetRequest,
  deletePet as deletePetRequest,
  getPet as getPetRequest,
  listPets,
  updatePet as updatePetRequest,
} from "@/features/pets/api";
import type { Pet, PetRequest, PetsStatus } from "@/features/pets/types";
import { type ApiError, normalizeApiError } from "@/lib/api/api-error";

export type PetsController = {
  pets: Pet[];
  status: PetsStatus;
  error: ApiError | null;
  reload: () => Promise<void>;
  loadPet: (id: string, signal?: AbortSignal) => Promise<Pet>;
  refreshPet: (id: string) => Promise<Pet>;
  createPet: (request: PetRequest) => Promise<Pet>;
  updatePet: (id: string, request: PetRequest) => Promise<Pet>;
  deletePet: (id: string) => Promise<void>;
};

export function usePets(enabled: boolean): PetsController {
  const [pets, setPets] = useState<Pet[]>([]);
  const [status, setStatus] = useState<PetsStatus>("idle");
  const [error, setError] = useState<ApiError | null>(null);
  const enabledRef = useRef(enabled);
  const cicloRef = useRef(0);
  const recargaEnCursoRef = useRef<Promise<void> | null>(null);

  const reload = useCallback((): Promise<void> => {
    if (!enabledRef.current) return Promise.resolve();
    // Las llamadas concurrentes esperan la misma consulta, sin otro GET.
    if (recargaEnCursoRef.current) return recargaEnCursoRef.current;

    const ciclo = cicloRef.current;
    const sigueVigente = () => enabledRef.current && cicloRef.current === ciclo;
    setStatus("loading");
    setError(null);

    // Se registra el bloqueo antes de invocar la API, incluso si esta lanza
    // una excepción síncrona. Su finalización siempre libera la operación.
    const tarea = Promise.resolve().then(async () => {
      if (!sigueVigente()) return;
      try {
        const result = await listPets();
        if (!sigueVigente()) return;
        setPets(result);
        setStatus("success");
      } catch (caught) {
        if (!sigueVigente()) return;
        setError(normalizeApiError(caught));
        setStatus("error");
      }
    });
    const recarga: Promise<void> = tarea.finally(() => {
      // Una consulta de un ciclo anterior no desbloquea la consulta actual.
      if (recargaEnCursoRef.current === recarga) recargaEnCursoRef.current = null;
    });
    recargaEnCursoRef.current = recarga;
    return recarga;
  }, []);

  useEffect(() => {
    let active = true;
    enabledRef.current = enabled;
    queueMicrotask(() => {
      if (!active) return;
      if (enabled) {
        void reload();
      } else {
        setPets([]);
        setError(null);
        setStatus("idle");
      }
    });
    return () => {
      active = false;
      enabledRef.current = false;
      cicloRef.current += 1;
      recargaEnCursoRef.current = null;
    };
  }, [enabled, reload]);

  const loadPet = useCallback((id: string, signal?: AbortSignal) => getPetRequest(id, signal), []);

  const refreshPet = useCallback(async (id: string) => {
    const updated = await getPetRequest(id);
    setPets((current) => current.map((pet) => pet.idMascota === id ? updated : pet));
    return updated;
  }, []);

  const createPet = useCallback(async (request: PetRequest) => {
    const created = await createPetRequest(request);
    setPets((current) => [...current, created]);
    setStatus("success");
    return created;
  }, []);

  const updatePet = useCallback(async (id: string, request: PetRequest) => {
    const updated = await updatePetRequest(id, request);
    setPets((current) => current.map((pet) => pet.idMascota === id ? updated : pet));
    return updated;
  }, []);

  const deletePet = useCallback(async (id: string) => {
    await deletePetRequest(id);
    setPets((current) => current.filter((pet) => pet.idMascota !== id));
  }, []);

  return { pets, status, error, reload, loadPet, refreshPet, createPet, updatePet, deletePet };
}
