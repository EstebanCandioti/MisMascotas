package com.MisMascotas.backend.DTO;

import java.util.UUID;

public record AlbumMascotaResponseDTO(UUID mascotaId, String nombreMascota, boolean mascotaEliminada) {}
