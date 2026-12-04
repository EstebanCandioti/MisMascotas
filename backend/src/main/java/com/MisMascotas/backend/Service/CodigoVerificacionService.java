package com.MisMascotas.backend.Service;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.MisMascotas.backend.Entity.CodigoVerificacion;
import com.MisMascotas.backend.Entity.Usuario;
import com.MisMascotas.backend.Exception.CodigoExpiradoException;
import com.MisMascotas.backend.Exception.CodigoInvalidoException;
import com.MisMascotas.backend.Exception.EsperaCodigoVerificacionException;
import com.MisMascotas.backend.Repository.CodigoVerificacionRepository;
import com.MisMascotas.backend.Repository.UsuarioRepository;

@Service
public class CodigoVerificacionService {

    private static final int CODIGO_MIN = 100000;
    private static final int CODIGO_RANGO = 900000;

    @Value("${auth.codigo-verificacion.expiracion-minutos:10}")
    private long minutosValidezCodigo;

    private final CodigoVerificacionRepository codigoVerificacionRepository;
    private final UsuarioRepository usuarios;
    private final Clock reloj;
    private final ApplicationEventPublisher eventos;
    private final PoliticaDosFactores politica;
    private final AlertasDosFactoresService alertas;
    private final SecureRandom secureRandom = new SecureRandom();

    public CodigoVerificacionService(CodigoVerificacionRepository codigoVerificacionRepository,
            UsuarioRepository usuarios, Clock reloj, ApplicationEventPublisher eventos,
            PoliticaDosFactores politica, AlertasDosFactoresService alertas) {
        this.codigoVerificacionRepository = codigoVerificacionRepository;
        this.usuarios = usuarios;
        this.reloj = reloj;
        this.eventos = eventos;
        this.politica = politica;
        this.alertas = alertas;
    }

    @Transactional
    public CodigoVerificacion generarParaUsuario(Usuario usuario) {
        var usuarioBloqueado = usuarios.findActivoPorIdYVersionConBloqueo(usuario.getIdUsuario(), usuario.getVersionSesion())
                .orElseThrow(() -> new BadCredentialsException("La cuenta no esta disponible"));
        if (!usuarioBloqueado.isActivo()) throw new BadCredentialsException("La cuenta no esta activa");
        // También protege el reenvío por vencimiento frente a un cambio de versión concurrente.
        if (usuarioBloqueado.getVersionSesion() != usuario.getVersionSesion())
            throw new BadCredentialsException("Token de verificacion invalido");
        // PostgreSQL conserva microsegundos; evitar fechas de emisión redondeadas hacia el futuro.
        var ahora = reloj.instant().truncatedTo(ChronoUnit.MICROS);
        long espera = politica.segundosRestantes(codigoVerificacionRepository
                .findTop4ByUsuario_IdUsuarioOrderByCreadoEnDescOrdenEmisionDesc(usuarioBloqueado.getIdUsuario()), ahora);
        if (espera > 0) {
            alertas.registrar(usuarioBloqueado.getIdUsuario(), "EMISION_EN_ESPERA");
            throw new EsperaCodigoVerificacionException(espera);
        }
        codigoVerificacionRepository.invalidarDisponibles(usuarioBloqueado.getIdUsuario());

        CodigoVerificacion codigoVerificacion = new CodigoVerificacion();
        codigoVerificacion.setUsuario(usuarioBloqueado);
        codigoVerificacion.setCodigo(generarCodigo());
        codigoVerificacion.setCreadoEn(ahora);
        codigoVerificacion.setExpiraEn(ahora.plus(minutosValidezCodigo, ChronoUnit.MINUTES));
        codigoVerificacion.setUsado(false);

        var guardado = codigoVerificacionRepository.save(codigoVerificacion);
        eventos.publishEvent(new CodigoVerificacionGenerado(usuarioBloqueado.getEmail(), guardado.getCodigo()));
        return guardado;
    }

    @Transactional
    public long generarParaUsuarioYObtenerEspera(Usuario usuario) {
        // La transacción conserva el bloqueo de la cuenta hasta calcular la espera de esta emisión.
        generarParaUsuario(usuario);
        return politica.segundosRestantes(codigoVerificacionRepository
                .findTop4ByUsuario_IdUsuarioOrderByCreadoEnDescOrdenEmisionDesc(usuario.getIdUsuario()),
                reloj.instant());
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void validarCodigo(UUID usuarioId, UUID idCodigoReservado, String codigoIngresado) {
        // No exigir intentos < máximo aquí: la quinta reserva también puede acertar.
        var ahora = reloj.instant();
        int consumidos = codigoVerificacionRepository.consumirSiDisponible(idCodigoReservado,
                usuarioId, codigoIngresado, ahora);
        if (consumidos != 1) {
            var codigo = codigoVerificacionRepository.findById(idCodigoReservado);
            if (codigo.isPresent() && !codigo.get().getUsado() && !codigo.get().getExpiraEn().isAfter(ahora))
                throw new CodigoExpiradoException("El codigo expiro. Te enviamos uno nuevo");
            alertas.registrar(usuarioId, "VERIFICACION_RECHAZADA");
            // La consulta escalar evita leer un contador anterior al UPDATE desde la caché de JPA.
            // Un código consumido o reemplazado ya no admite intentos, aunque exista otro nuevo.
            int restantes = codigoVerificacionRepository
                    .consultarIntentosDeCodigoDisponible(idCodigoReservado, usuarioId, ahora)
                    .map(intentos -> Math.max(0, politica.maxIntentos() - intentos))
                    .orElse(0);
            throw new CodigoInvalidoException("El codigo no es valido", restantes);
        }
    }

    private String generarCodigo() {
        return String.valueOf(CODIGO_MIN + secureRandom.nextInt(CODIGO_RANGO));
    }
}
