package com.MisMascotas.backend.Exception;

public class HistorialSinRegistrosException extends RuntimeException {
    public HistorialSinRegistrosException() {
        super("La mascota no tiene registros clínicos para exportar.");
    }
}
