package com.MisMascotas.backend.Service;

import java.time.Clock;
import java.util.UUID;

import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.MisMascotas.backend.Entity.TipoAccionAuditoria;
import com.MisMascotas.backend.Repository.CodigoVerificacionRepository;
import com.MisMascotas.backend.Repository.RefreshTokenRepository;
import com.MisMascotas.backend.Repository.UsuarioRepository;

import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;

/** Cambios locales de desactivación; la coordinación con Mercado Pago queda fuera de esta transacción. */
@Service
@RequiredArgsConstructor
public class DesactivacionCuentaService {
    private final UsuarioRepository usuarios;
    private final RefreshTokenRepository refresh;
    private final CodigoVerificacionRepository codigos;
    private final EventoAuditoriaPendienteService auditoria;
    private final EntityManager entidades;
    private final Clock reloj;

    @Transactional
    public void desactivar(UUID usuarioId, long versionSesion) {
        var cuenta = usuarios.findActivoPorIdYVersionConBloqueo(usuarioId, versionSesion)
                .orElseThrow(() -> new BadCredentialsException("Credenciales invalidas"));
        long versionNueva = Math.incrementExact(versionSesion);
        if (usuarios.desactivarSiVersionVigente(usuarioId, versionSesion) != 1) {
            throw new BadCredentialsException("Credenciales invalidas");
        }
        // La actualización modifica solo estado y versión, y evita sobrescribir datos de una copia JPA anterior.
        entidades.refresh(cuenta);
        refresh.revocarActivosPorUsuario(usuarioId, reloj.instant());
        codigos.invalidarDisponibles(usuarioId);
        auditoria.encolar(usuarioId, "usuario", TipoAccionAuditoria.DEACTIVATE, usuarioId,
                new EstadoCuenta(true, versionSesion), new EstadoCuenta(false, versionNueva));
    }

    private record EstadoCuenta(boolean activo, long versionSesion) {
    }
}
