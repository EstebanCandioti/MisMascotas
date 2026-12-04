package com.MisMascotas.backend.Exception;

public class CodigoInvalidoException extends RuntimeException {
    private final int intentosRestantes;

    public CodigoInvalidoException(String mensaje) {
        this(mensaje, 0);
    }

    public CodigoInvalidoException(String mensaje, int intentosRestantes) {
        super(mensaje);
        this.intentosRestantes = Math.max(0, intentosRestantes);
    }

    public int getIntentosRestantes() {
        return intentosRestantes;
    }
}
