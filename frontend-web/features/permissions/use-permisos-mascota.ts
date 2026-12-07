"use client";

import { useCallback } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { useCuidadoCompartido } from "@/features/cuidado-compartido/cuidado-compartido-context";
import { calcularPermisosMascota, obtenerPerfilSobreMascota } from "./permisos-mascota";
import type { MascotaConPropietario } from "./tipos";

/** Resuelve colecciones sin llamar hooks dentro de bucles o selectores. */
export function useConsultaPermisos() {
  const { user } = useAuth();
  const cuidado = useCuidadoCompartido();
  const consultar = useCallback((mascota: MascotaConPropietario | null | undefined) => {
    const perfil = obtenerPerfilSobreMascota(user?.idUsuario, mascota, cuidado.vinculos);
    const esPropietario = perfil === "propietario";
    const permisos = calcularPermisosMascota(perfil, user?.esPremium === true);
    const disponible = esPropietario || cuidado.estado === "listo";
    // La lectura previamente confirmada puede continuar durante una revalidación.
    // Las escrituras compartidas esperan el resultado actual.
    return { ...permisos, perfil,
      // Mantiene un borrador durante la consulta; enviar siempre exige puedeGestionarSalud.
      puedeMantenerFormularioSalud: permisos.puedeGestionarSalud,
      puedeGestionarSalud: disponible && permisos.puedeGestionarSalud,
      puedeConfirmarRecordatorio: disponible && permisos.puedeConfirmarRecordatorio,
      puedeDesconfirmarRecordatorio: disponible && permisos.puedeDesconfirmarRecordatorio,
      cargando: !esPropietario && cuidado.estado === "cargando",
      error: esPropietario ? null : cuidado.error,
      accesoRevocado: Boolean(mascota && !esPropietario && cuidado.consultado && perfil === "sinAcceso"),
    };
  }, [user?.idUsuario, user?.esPremium, cuidado.vinculos, cuidado.estado, cuidado.error, cuidado.consultado]);
  return { consultar, recargar: cuidado.recargar, estado: cuidado.estado, error: cuidado.error };
}
export function usePermisosMascota(mascota: MascotaConPropietario | null | undefined) {
  return useConsultaPermisos().consultar(mascota);
}
