package com.MisMascotas.backend.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import com.MisMascotas.backend.Entity.CodigoVerificacion;

/** Reglas compartidas de verificación y emisión; no modifica las sesiones ni el refresh. */
@Component
public class PoliticaDosFactores {
    private final int maxIntentos;
    private final List<Long> esperasMinutos;
    private final Duration reinicioInactividad;

    public PoliticaDosFactores(@Value("${auth.codigo-verificacion.max-intentos:5}") int maxIntentos,
            @Value("${auth.codigo-verificacion.esperas-minutos:0,1,5,15,60}") List<Long> esperasMinutos,
            @Value("${auth.codigo-verificacion.reinicio-horas:24}") long reinicioHoras) {
        if (maxIntentos < 1 || reinicioHoras < 1 || esperasMinutos.size() != 5
                || esperasMinutos.getFirst() != 0 || esperasMinutos.stream().anyMatch(v -> v < 0)) {
            throw new IllegalArgumentException("La configuración de límites 2FA no es válida");
        }
        for (int i = 1; i < esperasMinutos.size(); i++) {
            if (esperasMinutos.get(i) < esperasMinutos.get(i - 1)) {
                throw new IllegalArgumentException("Las esperas de emisión deben ser crecientes");
            }
        }
        this.maxIntentos = maxIntentos;
        this.esperasMinutos = List.copyOf(esperasMinutos);
        this.reinicioInactividad = Duration.ofHours(reinicioHoras);
    }

    public int maxIntentos() { return maxIntentos; }

    /** Las cuatro emisiones más recientes alcanzan para determinar el nivel máximo. */
    public long segundosRestantes(List<CodigoVerificacion> recientes, Instant ahora) {
        if (recientes.isEmpty()) return 0;
        CodigoVerificacion ultimo = recientes.getFirst();
        if (Duration.between(ultimo.getCreadoEn(), ahora).compareTo(reinicioInactividad) >= 0) return 0;
        int racha = 0;
        CodigoVerificacion posterior = null;
        for (CodigoVerificacion codigo : recientes) {
            if (codigo.getVerificadoEn() != null) break;
            if (posterior != null && Duration.between(codigo.getCreadoEn(), posterior.getCreadoEn())
                    .compareTo(reinicioInactividad) >= 0) break;
            racha++;
            posterior = codigo;
        }
        Duration restante = Duration.between(ahora,
                ultimo.getCreadoEn().plus(Duration.ofMinutes(esperasMinutos.get(Math.min(racha, 4)))));
        if (restante.isNegative() || restante.isZero()) return 0;
        return restante.getSeconds() + (restante.getNano() == 0 ? 0 : 1);
    }
}
