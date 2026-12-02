package com.MisMascotas.backend.DTO;

import org.hibernate.validator.constraints.CodePointLength;

import jakarta.validation.constraints.NotBlank;

public record FotoRequestDTO(
    @NotBlank(message = "La URL del archivo es obligatoria")
    String urlArchivo,

    @CodePointLength(max = 20, message = "No puede superar los 20 caracteres")
    String formato
) {}
