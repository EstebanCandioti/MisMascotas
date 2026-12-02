package com.MisMascotas.backend.Exception;

public class EmailYaRegistradoException extends RuntimeException {
    public EmailYaRegistradoException() {
        super("El email ya esta registrado");
    }
}
