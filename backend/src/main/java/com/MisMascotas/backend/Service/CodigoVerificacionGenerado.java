package com.MisMascotas.backend.Service;

/** Evento interno y transitorio; no se registra el código en logs ni auditoría. */
public record CodigoVerificacionGenerado(String email, String codigo) {}
