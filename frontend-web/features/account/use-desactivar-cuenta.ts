"use client";

import { useRef, useState } from "react";

import { desactivarCuenta } from "@/features/account/api";
import { useAuth } from "@/features/auth/auth-context";
import { normalizeApiError } from "@/lib/api/api-error";

type EstadoDesactivacion = "inactivo" | "enviando" | "error";

export function obtenerMensajeDeDesactivacion(errorRecibido: unknown): string {
  const error = normalizeApiError(errorRecibido);
  if (error.status === 409) {
    return "No se pudo confirmar la desactivación. Tu cuenta sigue activa. Algunas renovaciones podrían haberse cancelado; podés volver a intentar.";
  }
  if (error.kind === "network") {
    return "No pudimos confirmar si la cuenta se desactivó porque se perdió la conexión. Revisá tu conexión y volvé a intentar; no podemos asegurar el resultado del intento anterior.";
  }
  if (error.kind === "session-expired" || error.status === 401) {
    return "No se pudo confirmar la desactivación con esta sesión. Iniciá sesión nuevamente para comprobar el estado de tu cuenta.";
  }
  return "No se pudo completar la desactivación. Volvé a intentar. Si el problema continúa, intentá más tarde.";
}

export function useDesactivarCuenta() {
  const { finalizarSesionPorDesactivacion } = useAuth();
  const [estado, setEstado] = useState<EstadoDesactivacion>("inactivo");
  const [error, setError] = useState("");
  const solicitudEnCurso = useRef(false);

  const confirmarDesactivacion = async () => {
    // El ref evita duplicados incluso antes de que se renderice el botón deshabilitado.
    if (solicitudEnCurso.current) return;
    solicitudEnCurso.current = true;
    setEstado("enviando");
    setError("");

    try {
      await desactivarCuenta();
    } catch (errorRecibido) {
      solicitudEnCurso.current = false;
      setError(obtenerMensajeDeDesactivacion(errorRecibido));
      setEstado("error");
      return;
    }

    // Solo un éxito confirmado limpia la sesión. El modal se desmonta al salir del área privada.
    finalizarSesionPorDesactivacion();
  };

  return { enviando: estado === "enviando", error, confirmarDesactivacion };
}
