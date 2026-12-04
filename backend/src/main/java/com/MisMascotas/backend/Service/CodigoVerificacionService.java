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
import com.MisMascotas.backend.DTO.EstadoCodigoVerificacionResponseDTO;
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
    public EstadoCodigoVerificacionResponseDTO generarParaUsuarioYObtenerEstado(Usuario usuario) {
        // Conservar el bloqueo hasta leer el presupuesto y la espera de esta emisión.
        generarParaUsuario(usuario);
        return obtenerEstado(usuario.getIdUsuario());
    }

    @Transactional
    public EstadoCodigoVerificacionResponseDTO consultarEstado(UUID usuarioId, long versionSesion) {
        // Coordinar la lectura con emisión, reservas y desactivación, sin modificar la cuenta.
        usuarios.findActivoPorIdYVersionConBloqueo(usuarioId, versionSesion)
                .orElseThrow(() -> new BadCredentialsException("Token de verificacion invalido"));
        return obtenerEstado(usuarioId);
    }

    private EstadoCodigoVerificacionResponseDTO obtenerEstado(UUID usuarioId) {
        var ahora = reloj.instant();
        int restantes = codigoVerificacionRepository
                .findFirstByUsuario_IdUsuarioAndUsadoFalseOrderByCreadoEnDesc(usuarioId)
                .flatMap(codigo -> codigoVerificacionRepository
                        .consultarIntentosDeCodigoDisponible(codigo.getIdCodigo(), usuarioId, ahora))
                .map(intentos -> Math.max(0, politica.maxIntentos() - intentos))
                .orElse(0);
        long espera = politica.segundosRestantes(codigoVerificacionRepository
                .findTop4ByUsuario_IdUsuarioOrderByCreadoEnDescOrdenEmisionDesc(usuarioId), ahora);
        return new EstadoCodigoVerificacionResponseDTO(restantes, espera);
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
