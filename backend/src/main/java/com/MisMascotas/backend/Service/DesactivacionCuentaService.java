package com.MisMascotas.backend.Service;

import java.time.Clock;
import java.util.UUID;
import java.util.Map;
import com.MisMascotas.backend.Entity.Usuario;
import com.MisMascotas.backend.Exception.DesactivacionNoConfirmadaException;
import com.MisMascotas.backend.Repository.SuscripcionRepository;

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
    private final SuscripcionRepository suscripciones;

    @Transactional
    public void desactivar(UUID usuarioId, long versionSesion) {
        var cuenta = usuarios.findActivoPorIdYVersionConBloqueo(usuarioId, versionSesion)
                .orElseThrow(() -> new BadCredentialsException("Credenciales invalidas"));
        desactivarBloqueada(cuenta, usuarioId, versionSesion);
    }

    @Transactional
    public void desactivarConMandatosConfirmados(UUID usuarioId, long versionSesion, Map<UUID, String> confirmadas) {
        var cuenta = usuarios.findActivoPorIdYVersionConBloqueo(usuarioId, versionSesion)
                .orElseThrow(() -> new BadCredentialsException("Credenciales invalidas"));
        var actuales = new java.util.HashMap<UUID, String>();
        for (var mandato : suscripciones.buscarMandatosDeCuenta(usuarioId)) {
            String idMp = mandato.getIdMercadoPago();
            if (idMp == null || idMp.isBlank()) {
                if (!"CANCELADA".equals(mandato.getEstado())) throw new DesactivacionNoConfirmadaException();
                continue;
            }
            if (!"CANCELADA".equals(mandato.getEstado())
                    || !("cancelled".equals(mandato.getEstadoMercadoPago()) || "canceled".equals(mandato.getEstadoMercadoPago())))
                throw new DesactivacionNoConfirmadaException();
            actuales.put(mandato.getIdSuscripcion(), idMp);
        }
        // Una suscripción aparecida o cambiada durante las llamadas a MP exige volver a verificar.
        if (!actuales.equals(confirmadas)) throw new DesactivacionNoConfirmadaException();
        desactivarBloqueada(cuenta, usuarioId, versionSesion);
    }

    private void desactivarBloqueada(Usuario cuenta, UUID usuarioId, long versionSesion) {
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
