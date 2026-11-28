package com.MisMascotas.backend.Service;

import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import com.MisMascotas.backend.Exportacion.GeneradorHistorialPdf;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class ExportacionHistorialPdfService {
    private static final Logger logger = LoggerFactory.getLogger(ExportacionHistorialPdfService.class);
    private final ConsultaHistorialPdfService consulta;
    private final GeneradorHistorialPdf generador;
    private final AuditoriaExportacionPdfService auditoria;

    public byte[] exportar(UUID mascotaId, UUID actorId) {
        var datos = consulta.consultar(mascotaId, actorId);
        var documento = generador.generar(datos);
        try {
            auditoria.registrar(actorId, mascotaId, datos.generadoEn(), datos.eventos().size());
        } catch (RuntimeException error) {
            // CU24: un fallo de auditoría no impide entregar el documento ya generado.
            // Los eventos encolados se reintentan mediante el procesador existente.
            logger.error("No se pudo encolar la exportación PDF: actor={}, mascota={}, generadoEn={}, causa={}",
                    actorId, mascotaId, datos.generadoEn(), error.getClass().getSimpleName());
        }
        return documento;
    }
}
