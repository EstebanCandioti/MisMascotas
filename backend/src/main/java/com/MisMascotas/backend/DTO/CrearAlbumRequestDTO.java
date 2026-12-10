package com.MisMascotas.backend.DTO;

import java.util.List;
import java.util.UUID;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import org.hibernate.validator.constraints.CodePointLength;

public record CrearAlbumRequestDTO(
    @NotBlank(message = "El nombre es obligatorio")
    @CodePointLength(max = 150, message = "No puede superar los 150 caracteres") String nombre,
    String descripcion,
    @NotEmpty(message = "Selecciona al menos una mascota") List<@NotNull UUID> mascotaIds
) {}
