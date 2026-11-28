package com.MisMascotas.backend.DTO;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/** Datos clínicos para el documento. No incluye imágenes ni identidades de usuarios. */
public record HistorialClinicoPdfDTO(String nombreMascota, Instant generadoEn, List<Evento> eventos) {
    public HistorialClinicoPdfDTO {
        eventos = List.copyOf(eventos);
    }

    public record Evento(String tipo, Instant fecha, String nombre, String dosis, BigDecimal valorPeso,
            String motivo, String diagnostico, String observaciones) {}
}
