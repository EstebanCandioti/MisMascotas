package com.MisMascotas.backend.Service;

import java.util.HashMap;
import java.util.UUID;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import com.MisMascotas.backend.DTO.CancelarSuscripcionResponseDTO.Resultado;
import com.MisMascotas.backend.Exception.DesactivacionNoConfirmadaException;
import com.MisMascotas.backend.Repository.SuscripcionRepository;
import com.MisMascotas.backend.Repository.UsuarioRepository;
import lombok.RequiredArgsConstructor;

/** Verifica cancelaciones fuera de SQL y completa después la desactivación local atómica. */
@Service
@RequiredArgsConstructor
public class DesactivacionCuentaPropiaService {
    private final UsuarioRepository usuarios;
    private final SuscripcionRepository suscripciones;
    private final SuscripcionCancelacionService cancelacion;
    private final DesactivacionCuentaService desactivacion;

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public void desactivar(UUID usuarioId, long versionSesion) {
        if (!usuarios.existsByIdUsuarioAndActivoTrueAndVersionSesion(usuarioId, versionSesion)) {
            throw new BadCredentialsException("Credenciales invalidas");
        }
        var confirmadas = new HashMap<UUID, String>();
        for (var mandato : suscripciones.buscarMandatosDeCuenta(usuarioId)) {
            String idMp = mandato.getIdMercadoPago();
            if (idMp == null || idMp.isBlank()) {
                // Un alta pendiente sin ID puede tener una creación remota cuya respuesta se perdió.
                if (!"CANCELADA".equals(mandato.getEstado())) throw rechazo(usuarioId, versionSesion);
                continue;
            }
            var resultado = cancelacion.cancelarParaDesactivar(usuarioId, mandato.getIdSuscripcion());
            if (resultado.resultado() != Resultado.CANCELADA && resultado.resultado() != Resultado.YA_CANCELADA)
                throw rechazo(usuarioId, versionSesion);
            confirmadas.put(mandato.getIdSuscripcion(), idMp);
        }
        desactivacion.desactivarConMandatosConfirmados(usuarioId, versionSesion, confirmadas);
    }

    private RuntimeException rechazo(UUID usuarioId, long versionSesion) {
        if (!usuarios.existsByIdUsuarioAndActivoTrueAndVersionSesion(usuarioId, versionSesion))
            return new BadCredentialsException("Credenciales invalidas");
        return new DesactivacionNoConfirmadaException();
    }
}
