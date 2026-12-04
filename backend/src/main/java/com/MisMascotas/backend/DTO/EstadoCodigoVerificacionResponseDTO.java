package com.MisMascotas.backend.DTO;

/** Estado del código disponible de la cuenta; no incluye el código ni emite credenciales. */
public record EstadoCodigoVerificacionResponseDTO(
        int intentosRestantes,
        long reenvioDisponibleEnSegundos) {
}
