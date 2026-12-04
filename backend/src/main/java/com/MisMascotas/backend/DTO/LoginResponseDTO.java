package com.MisMascotas.backend.DTO;

public record LoginResponseDTO(
        String token,
        String tipo,
        String mensaje,
        long reenvioDisponibleEnSegundos,
        int intentosRestantes) {

    public LoginResponseDTO(String token, String mensaje) {
        this(token, "Bearer", mensaje, 0, 0);
    }

    public LoginResponseDTO(String token, String tipo, String mensaje) {
        this(token, tipo, mensaje, 0, 0);
    }

    public LoginResponseDTO(String token, String mensaje, long reenvioDisponibleEnSegundos) {
        this(token, "Bearer", mensaje, reenvioDisponibleEnSegundos, 0);
    }
    public LoginResponseDTO(String token, String mensaje, EstadoCodigoVerificacionResponseDTO estado) {
        this(token, "Bearer", mensaje, estado.reenvioDisponibleEnSegundos(), estado.intentosRestantes());
    }
}
