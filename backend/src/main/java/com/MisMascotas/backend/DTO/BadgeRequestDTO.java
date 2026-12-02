package com.MisMascotas.backend.DTO;

import org.hibernate.validator.constraints.CodePointLength;

import java.util.UUID;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record BadgeRequestDTO(
    @NotNull(message = "El ID de la mascota es obligatorio")
    UUID mascotaId,

    @NotBlank(message = "El texto es obligatorio")
    @CodePointLength(max = 100, message = "No puede superar los 100 caracteres")
    String texto,

    @CodePointLength(max = 10, message = "No puede superar los 10 caracteres")
    String emoji
) {}
