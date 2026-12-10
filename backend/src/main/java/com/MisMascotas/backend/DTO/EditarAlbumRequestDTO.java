package com.MisMascotas.backend.DTO;

import jakarta.validation.constraints.NotBlank;
import org.hibernate.validator.constraints.CodePointLength;

/** Las asociaciones no se modifican mediante la edición de texto. */
public record EditarAlbumRequestDTO(
    @NotBlank(message = "El nombre es obligatorio")
    @CodePointLength(max = 150, message = "No puede superar los 150 caracteres") String nombre,
    String descripcion
) {}
