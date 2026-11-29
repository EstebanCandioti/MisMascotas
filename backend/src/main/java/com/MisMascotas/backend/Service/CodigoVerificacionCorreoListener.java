package com.MisMascotas.backend.Service;

import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import lombok.RequiredArgsConstructor;

@Component
@RequiredArgsConstructor
public class CodigoVerificacionCorreoListener {
    private final EmailService correo;

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void enviar(CodigoVerificacionGenerado aviso) {
        // EmailService realiza el envío asíncrono después de confirmar la persistencia del código.
        correo.enviarCodigoVerificacion(aviso.email(), aviso.codigo());
    }
}
