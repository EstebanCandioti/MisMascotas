package com.MisMascotas.backend.Service;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.MisMascotas.backend.Entity.TipoAccionAuditoria;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class AuditoriaExportacionPdfService {
    private final EventoAuditoriaPendienteService pendientes;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void registrar(UUID actorId, UUID mascotaId, Instant generadoEn, int cantidadEventos) {
        pendientes.encolar(actorId, "historial_clinico", TipoAccionAuditoria.EXPORT, mascotaId, null,
                Map.of("generadoEn", generadoEn.toString(), "cantidadEventos", cantidadEventos));
    }
}
