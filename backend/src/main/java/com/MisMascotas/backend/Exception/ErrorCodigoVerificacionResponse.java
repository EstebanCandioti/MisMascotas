package com.MisMascotas.backend.Exception;

import java.time.Instant;

/** Conserva los campos comunes del error y agrega el presupuesto del código evaluado. */
public record ErrorCodigoVerificacionResponse(
        String codigo,
        String mensaje,
        Instant timestamp,
        int intentosRestantes) {
}
