package com.MisMascotas.backend.Service;

import java.time.Clock;
import java.util.Comparator;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import com.MisMascotas.backend.DTO.HistorialClinicoPdfDTO;
import com.MisMascotas.backend.Entity.EventoClinico;
import com.MisMascotas.backend.Exception.HistorialSinRegistrosException;
import com.MisMascotas.backend.Repository.EventoClinicoRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class ConsultaHistorialPdfService {
    private final AccesoMascotaService acceso;
    private final EventoClinicoRepository eventos;
    private final Clock reloj;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public HistorialClinicoPdfDTO consultar(UUID mascotaId, UUID actorId) {
        var mascota = acceso.verificarLectura(mascotaId, actorId);
        var historial = eventos.findByMascotaIdOrderByFechaDesc(mascotaId);
        if (historial.isEmpty()) throw new HistorialSinRegistrosException();
        var filas = historial.stream()
                .sorted(Comparator.comparing(EventoClinico::getFecha).reversed()
                        .thenComparing(e -> e.getIdEvento().toString()))
                .map(e -> new HistorialClinicoPdfDTO.Evento(e.getTipo(), e.getFecha(), e.getNombre(), e.getDosis(),
                        e.getValorPeso(), e.getMotivo(), e.getDiagnostico(), e.getObservaciones()))
                .toList();
        return new HistorialClinicoPdfDTO(mascota.getNombre(), reloj.instant(), filas);
    }
}
