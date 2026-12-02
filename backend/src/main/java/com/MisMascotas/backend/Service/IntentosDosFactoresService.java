package com.MisMascotas.backend.Service;

import java.util.UUID;
import java.time.Clock;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import com.MisMascotas.backend.Repository.CodigoVerificacionRepository;
import com.MisMascotas.backend.Repository.UsuarioRepository;
import com.MisMascotas.backend.Exception.CodigoExpiradoException;
import com.MisMascotas.backend.Exception.CodigoInvalidoException;
import lombok.RequiredArgsConstructor;

/** Confirma el presupuesto antes de comparar; termina antes de abrir la transacción de sesión. */
@Service
@RequiredArgsConstructor
public class IntentosDosFactoresService {
    private final CodigoVerificacionRepository codigos;
    private final UsuarioRepository usuarios;
    private final PoliticaDosFactores politica;
    private final Clock reloj;
    private final AlertasDosFactoresService alertas;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public UUID reservar(UUID usuarioId, long versionSesion) {
        var usuario = usuarios.findActivoPorIdYVersionConBloqueo(usuarioId, versionSesion)
                .orElseThrow(() -> new BadCredentialsException("La cuenta no esta disponible"));
        if (!usuario.isActivo()) throw new BadCredentialsException("La cuenta no esta activa");
        if (usuario.getVersionSesion() != versionSesion)
            throw new BadCredentialsException("Token de verificacion invalido");
        var codigo = codigos.findFirstByUsuario_IdUsuarioAndUsadoFalseOrderByCreadoEnDesc(usuarioId)
                .orElseThrow(() -> new CodigoInvalidoException("El codigo no es valido"));
        if (codigo.getIntentosVerificacion() >= politica.maxIntentos()) {
            alertas.registrar(usuarioId, "CODIGO_AGOTADO");
            throw new CodigoInvalidoException("El codigo no es valido");
        }
        var ahora = reloj.instant();
        if (!codigo.getExpiraEn().isAfter(ahora)) {
            throw new CodigoExpiradoException("El codigo expiro. Te enviamos uno nuevo");
        }
        if (codigos.reservarIntento(codigo.getIdCodigo(), usuarioId, ahora, politica.maxIntentos()) != 1)
            throw new CodigoInvalidoException("El codigo no es valido");
        return codigo.getIdCodigo();
    }
}
