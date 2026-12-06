package com.MisMascotas.backend.DTO;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record MascotaResponseDTO(
    UUID idMascota,
    UUID propietarioId,
    String nombre,
    String especie,
    String raza,
    LocalDate fechaNacimiento,
    boolean fechaAproximada,
    Integer edadValor,
    String edadUnidad,
    String fotoPerfil,
    BigDecimal pesoActual,
    String notas,
    Instant creadoEn,
    String avatarId
) {
    /** Compatibilidad de los consumidores Java anteriores; las respuestas HTTP incluyen avatarId. */
    public MascotaResponseDTO(UUID idMascota, UUID propietarioId, String nombre, String especie,
            String raza, LocalDate fechaNacimiento, boolean fechaAproximada, Integer edadValor,
            String edadUnidad, String fotoPerfil, BigDecimal pesoActual, String notas, Instant creadoEn) {
        this(idMascota, propietarioId, nombre, especie, raza, fechaNacimiento, fechaAproximada,
                edadValor, edadUnidad, fotoPerfil, pesoActual, notas, creadoEn, null);
    }
}