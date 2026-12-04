package com.MisMascotas.backend.DTO;

public record LoginResponseDTO(
        String token,
        String tipo,
        String mensaje,
        long reenvioDisponibleEnSegundos) {

    public LoginResponseDTO(String token, String mensaje) {
        this(token, "Bearer", mensaje, 0);
    }

    public LoginResponseDTO(String token, String tipo, String mensaje) {
        this(token, tipo, mensaje, 0);
    }

    public LoginResponseDTO(String token, String mensaje, long reenvioDisponibleEnSegundos) {
        this(token, "Bearer", mensaje, reenvioDisponibleEnSegundos);
    }
}
