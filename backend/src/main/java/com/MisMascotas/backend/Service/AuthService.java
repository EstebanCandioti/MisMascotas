package com.MisMascotas.backend.Service;

import java.util.List;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.dao.DataIntegrityViolationException;

import com.MisMascotas.backend.DTO.AuthResponseDTO;
import com.MisMascotas.backend.DTO.EstadoCodigoVerificacionResponseDTO;
import com.MisMascotas.backend.DTO.LoginRequestDTO;
import com.MisMascotas.backend.DTO.LoginResponseDTO;
import com.MisMascotas.backend.DTO.RefreshTokenRequestDTO;
import com.MisMascotas.backend.DTO.RegistroRequestDTO;
import com.MisMascotas.backend.DTO.VerificarCodigoRequestDTO;
import com.MisMascotas.backend.Entity.TipoAccionAuditoria;
import com.MisMascotas.backend.Entity.Usuario;
import com.MisMascotas.backend.Exception.CodigoExpiradoException;
import com.MisMascotas.backend.Exception.CodigoInvalidoException;
import com.MisMascotas.backend.Exception.EmailYaRegistradoException;
import com.MisMascotas.backend.Repository.UsuarioRepository;
import com.MisMascotas.backend.Security.JwtService;
import com.MisMascotas.backend.Security.JwtService.TokenAcceso;
import com.MisMascotas.backend.Service.RefreshTokenService.RefreshTokenEmitido;
import com.MisMascotas.backend.Util.NormalizadorEmail;

@Service
public class AuthService {

    private static final Logger logger = LoggerFactory.getLogger(AuthService.class);
    private static final String TIPO_BEARER = "Bearer";

    private final UsuarioRepository usuarioRepository;
    private final CodigoVerificacionService codigoVerificacionService;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final RefreshTokenService refreshTokenService;
    private final LogAuditoriaService logAuditoriaService;
    private final VerificacionDosFactoresService verificacionDosFactoresService;
    private final IntentosDosFactoresService intentosDosFactoresService;

    public AuthService(
            UsuarioRepository usuarioRepository,
            CodigoVerificacionService codigoVerificacionService,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            RefreshTokenService refreshTokenService,
            LogAuditoriaService logAuditoriaService,
            VerificacionDosFactoresService verificacionDosFactoresService,
            IntentosDosFactoresService intentosDosFactoresService) {
        this.usuarioRepository = usuarioRepository;
        this.codigoVerificacionService = codigoVerificacionService;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.refreshTokenService = refreshTokenService;
        this.logAuditoriaService = logAuditoriaService;
        this.verificacionDosFactoresService = verificacionDosFactoresService;
        this.intentosDosFactoresService = intentosDosFactoresService;
    }

    public LoginResponseDTO registrar(RegistroRequestDTO request) {
        String emailNormalizado = NormalizadorEmail.normalizar(request.email());
        if (usuarioRepository.existsByEmail(emailNormalizado)) {
            throw new EmailYaRegistradoException();
        }

        Usuario usuario = new Usuario();
        usuario.setNombre(request.nombre().trim());
        usuario.setEmail(emailNormalizado);
        usuario.setPasswordHash(passwordEncoder.encode(request.password()));
        usuario.setActivo(true);
        usuario.setEsPremium(false);

        Usuario usuarioGuardado;
        try {
            // La restricción única resuelve la carrera posterior a existsByEmail.
            // El proxy del repository confirma o revierte la inserción antes de continuar.
            usuarioGuardado = usuarioRepository.saveAndFlush(usuario);
        } catch (DataIntegrityViolationException ex) {
            if (esEmailDuplicado(ex)) throw new EmailYaRegistradoException();
            throw ex;
        }
        registrarAuditoriaUsuario(
                usuarioGuardado,
                TipoAccionAuditoria.CREATE,
                construirValorUsuarioCreado(usuarioGuardado));

        var estado = generarYEnviarCodigoVerificacion(usuarioGuardado);
        String tokenPreAuth = jwtService.generarTokenPreAuth(usuarioGuardado);
        return new LoginResponseDTO(tokenPreAuth, "Codigo de verificacion enviado", estado);
    }

    private boolean esEmailDuplicado(DataIntegrityViolationException error) {
        Throwable causa = error;
        for (int profundidad = 0; causa != null && profundidad < 16; profundidad++, causa = causa.getCause()) {
            if (causa instanceof org.hibernate.exception.ConstraintViolationException restriccion
                    && "usuario_email_key".equals(restriccion.getConstraintName())
                    && "23505".equals(restriccion.getSQLState())) return true;
        }
        return false;
    }

    public LoginResponseDTO autenticarCredenciales(LoginRequestDTO request) {
        if (request.email() == null || request.email().trim().isEmpty()
                || request.password() == null || request.password().isEmpty()) {
            throw new BadCredentialsException("Credenciales invalidas");
        }

        Usuario usuario = usuarioRepository.findByEmail(NormalizadorEmail.normalizar(request.email()));
        if (usuario == null || !usuario.isActivo()
                || !passwordEncoder.matches(request.password(), usuario.getPasswordHash())) {
            throw new BadCredentialsException("Credenciales invalidas");
        }

        var estado = generarYEnviarCodigoVerificacion(usuario);
        String tokenPreAuth = jwtService.generarTokenPreAuth(usuario);
        return new LoginResponseDTO(tokenPreAuth, "Codigo de verificacion enviado", estado);
    }

    public LoginResponseDTO reenviarCodigo(String tokenPreAuth) {
        var preAutenticacion = jwtService.validarTokenPreAuth(tokenPreAuth);
        if (preAutenticacion == null) {
            throw new BadCredentialsException("Token de verificacion invalido");
        }

        Usuario usuario = usuarioRepository.findById(preAutenticacion.usuarioId())
                .filter(cuenta -> cuenta.isActivo()
                        && cuenta.getVersionSesion() == preAutenticacion.versionSesion())
                .orElseThrow(() -> new BadCredentialsException("Token de verificacion invalido"));

        // La emisión vuelve a validar la cuenta y la versión bajo bloqueo.
        var estado = generarYEnviarCodigoVerificacion(usuario);
        return new LoginResponseDTO(jwtService.generarTokenPreAuth(usuario), "Codigo de verificacion enviado", estado);
    }

    public EstadoCodigoVerificacionResponseDTO consultarEstadoCodigo(String tokenPreAuth) {
        var preAutenticacion = jwtService.validarTokenPreAuth(tokenPreAuth);
        if (preAutenticacion == null) {
            throw new BadCredentialsException("Token de verificacion invalido");
        }
        return codigoVerificacionService.consultarEstado(
                preAutenticacion.usuarioId(), preAutenticacion.versionSesion());
    }

    public AuthResponseDTO validarCodigoYCrearSesion(String tokenPreAuth, VerificarCodigoRequestDTO request) {
        var preAutenticacion = jwtService.validarTokenPreAuth(tokenPreAuth);
        if (preAutenticacion == null) {
            throw new BadCredentialsException("Token de verificacion invalido");
        }

        UUID usuarioId = preAutenticacion.usuarioId();
        long versionSesion = preAutenticacion.versionSesion();
        try {
            UUID idCodigoReservado = intentosDosFactoresService.reservar(usuarioId, versionSesion);
            return verificacionDosFactoresService.verificarYCrearSesion(
                    usuarioId, versionSesion, idCodigoReservado, request.codigo());
        } catch (CodigoExpiradoException ex) {
            Usuario usuario = usuarioRepository.findById(usuarioId)
                    .orElseThrow(() -> new CodigoInvalidoException("El codigo no es valido"));
            if (usuario.getVersionSesion() != versionSesion) {
                throw new BadCredentialsException("Token de verificacion invalido");
            }
            generarYEnviarCodigoVerificacion(usuario);
            throw ex;
        }
    }

    public AuthResponseDTO renovarSesion(RefreshTokenRequestDTO request) {
        RefreshTokenEmitido refreshToken = refreshTokenService.renovar(request.refreshToken());
        return emitirSesion(refreshToken.usuario(), refreshToken);
    }

    public void cerrarSesion(RefreshTokenRequestDTO request) {
        Usuario usuario = refreshTokenService.revocarTokenActual(request.refreshToken());
        registrarAuditoriaUsuario(usuario, TipoAccionAuditoria.LOGOUT, null);
    }

    private AuthResponseDTO emitirSesion(Usuario usuario, RefreshTokenEmitido refreshToken) {
        TokenAcceso accessToken = jwtService.generarTokenAcceso(usuario);
        return new AuthResponseDTO(
                accessToken.token(),
                refreshToken.token(),
                TIPO_BEARER,
                accessToken.expiraEn());
    }

    private EstadoCodigoVerificacionResponseDTO generarYEnviarCodigoVerificacion(Usuario usuario) {
        return codigoVerificacionService.generarParaUsuarioYObtenerEstado(usuario);
    }

    private void registrarAuditoriaUsuario(Usuario usuario, TipoAccionAuditoria accion, String valorNuevo) {
        Authentication autenticacionAnterior = SecurityContextHolder.getContext().getAuthentication();

        try {
            UsernamePasswordAuthenticationToken autenticacionTemporal = new UsernamePasswordAuthenticationToken(
                    usuario.getEmail(),
                    null,
                    List.of());
            SecurityContextHolder.getContext().setAuthentication(autenticacionTemporal);

            logAuditoriaService.registrar(
                    "usuario",
                    accion,
                    usuario.getIdUsuario(),
                    null,
                    valorNuevo);
        } catch (Exception ex) {
            logger.warn(
                    "No se pudo registrar auditoria de auth {} para usuario {}: {}",
                    accion,
                    usuario.getIdUsuario(),
                    ex.getMessage());
        } finally {
            SecurityContextHolder.getContext().setAuthentication(autenticacionAnterior);
        }
    }

    private String construirValorUsuarioCreado(Usuario usuario) {
        return String.format(
                "{\"idUsuario\":\"%s\",\"email\":\"%s\",\"nombre\":\"%s\",\"activo\":%s,\"esPremium\":%s}",
                usuario.getIdUsuario(),
                escaparJson(usuario.getEmail()),
                escaparJson(usuario.getNombre()),
                usuario.isActivo(),
                usuario.isEsPremium());
    }

    private String escaparJson(String valor) {
        if (valor == null) {
            return "";
        }

        return valor.replace("\\", "\\\\").replace("\"", "\\\"");
    }
}
