package com.MisMascotas.backend.Service;

import java.util.UUID;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.MisMascotas.backend.DTO.AuthResponseDTO;
import com.MisMascotas.backend.Entity.TipoAccionAuditoria;
import com.MisMascotas.backend.Repository.UsuarioRepository;
import com.MisMascotas.backend.Security.JwtService;
import lombok.RequiredArgsConstructor;

/** El consumo y la sesión se confirman juntos antes de devolver las credenciales al controller. */
@Service
@RequiredArgsConstructor
public class VerificacionDosFactoresService {
    private final UsuarioRepository usuarios;
    private final CodigoVerificacionService codigos;
    private final RefreshTokenService sesiones;
    private final JwtService jwt;
    private final EventoAuditoriaPendienteService auditoria;

    @Transactional
    public AuthResponseDTO verificarYCrearSesion(UUID usuarioId, long versionSesion, UUID idCodigoReservado, String codigo) {
        var usuario = usuarios.findActivoPorIdYVersionConBloqueo(usuarioId, versionSesion)
                .orElseThrow(() -> new BadCredentialsException("La cuenta no esta disponible"));
        if (!usuario.isActivo()) throw new BadCredentialsException("La cuenta no esta activa");
        // La cuenta puede haber cambiado después de confirmar la reserva independiente.
        if (usuario.getVersionSesion() != versionSesion)
            throw new BadCredentialsException("Token de verificacion invalido");
        codigos.validarCodigo(usuarioId, idCodigoReservado, codigo);
        var refresh = sesiones.emitirParaUsuario(usuario);
        var acceso = jwt.generarTokenAcceso(usuario);
        auditoria.encolar(usuarioId, "usuario", TipoAccionAuditoria.LOGIN, usuarioId, null, null);
        return new AuthResponseDTO(acceso.token(), refresh.token(), "Bearer", acceso.expiraEn());
    }
}
