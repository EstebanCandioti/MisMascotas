package com.MisMascotas.backend.Exception;

public class DesactivacionNoConfirmadaException extends RuntimeException {
    public DesactivacionNoConfirmadaException() {
        super("No se pudo confirmar la cancelación de todas las renovaciones. La cuenta sigue activa; volvé a intentar");
    }
}
