package com.MisMascotas.backend.Service;

import java.time.Clock;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import lombok.RequiredArgsConstructor;

/** No registra valores de códigos, correos, contraseñas ni credenciales de sesión. */
@Service
@RequiredArgsConstructor
public class AlertasDosFactoresService {
    private static final Logger logger = LoggerFactory.getLogger(AlertasDosFactoresService.class);
    private final Clock reloj;

    public void registrar(UUID usuarioId, String motivo) {
        var atributos = RequestContextHolder.getRequestAttributes();
        String ip = atributos instanceof ServletRequestAttributes servlet
                ? servlet.getRequest().getRemoteAddr() : "sin-contexto-http";
        logger.warn("Alerta 2FA: motivo={}, cuenta={}, ip={}, fecha={}", motivo, usuarioId, ip, reloj.instant());
    }
}
