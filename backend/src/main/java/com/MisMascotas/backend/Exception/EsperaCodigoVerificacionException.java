package com.MisMascotas.backend.Exception;

/** Rechaza únicamente una nueva emisión; el código vigente todavía puede verificarse. */
public class EsperaCodigoVerificacionException extends RuntimeException {
    private final long segundosRestantes;

    public EsperaCodigoVerificacionException(long segundosRestantes) {
        super("Esperá " + segundosRestantes + " segundos antes de pedir otro código");
        this.segundosRestantes = segundosRestantes;
    }

    public long getSegundosRestantes() { return segundosRestantes; }
}
