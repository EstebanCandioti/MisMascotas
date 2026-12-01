package com.MisMascotas.backend.Security;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import java.util.UUID;

import javax.crypto.SecretKey;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import com.MisMascotas.backend.Entity.Usuario;
import com.MisMascotas.backend.Repository.UsuarioRepository;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;

@Service
public class JwtService {

    private static final String CLAIM_ID_USUARIO = "idUsuario";
    private static final String CLAIM_PRE_AUTH = "pre_auth";
    private static final String CLAIM_VERSION_SESION = "versionSesion";

    @Value("${jwt.secret}")
    private String secret;

    @Value("${jwt.access-token-expiration-minutes}")
    private long minutosExpiracionAccessToken;

    @Value("${jwt.pre-auth-expiration-minutes:10}")
    private long minutosExpiracionPreAuth;

    private final UsuarioRepository usuarioRepository;

    public JwtService(UsuarioRepository usuarioRepository) {
        this.usuarioRepository = usuarioRepository;
    }

    public String generarToken(String email) {
        if (email == null || email.trim().isEmpty()) {
            throw new IllegalArgumentException("El email es obligatorio");
        }

        String emailNormalizado = email.trim().toLowerCase();
        Usuario usuario = usuarioRepository.findByEmail(emailNormalizado);
        if (usuario == null) {
            throw new IllegalArgumentException("No existe un usuario con el email indicado");
        }

        return generarToken(usuario);
    }

    public String generarToken(Usuario usuario) {
        return generarTokenAcceso(usuario).token();
    }

    public TokenAcceso generarTokenAcceso(Usuario usuario) {
        validarUsuarioParaToken(usuario);

        Instant ahora = Instant.now();
        Instant expiracion = ahora.plus(minutosExpiracionAccessToken, ChronoUnit.MINUTES);
        String token = generarJwt(usuario, ahora, expiracion, false);

        return new TokenAcceso(token, expiracion);
    }

    public String generarTokenPreAuth(Usuario usuario) {
        validarUsuarioParaToken(usuario);

        Instant ahora = Instant.now();
        Instant expiracion = ahora.plus(minutosExpiracionPreAuth, ChronoUnit.MINUTES);
        return generarJwt(usuario, ahora, expiracion, true);
    }

    public String extraerEmail(String token) {
        try {
            return extraerClaims(token).getSubject();
        } catch (JwtException | IllegalArgumentException e) {
            return null;
        }
    }

    public UUID extraerIdUsuario(String token) {
        try {
            return extraerIdUsuarioDesdeClaims(extraerClaims(token));
        } catch (JwtException | IllegalArgumentException e) {
            return null;
        }
    }

    public PreAutenticacion validarTokenPreAuth(String token) {
        try {
            Claims claims = extraerClaims(token);
            Date expiracion = claims.getExpiration();
            Boolean preAuth = claims.get(CLAIM_PRE_AUTH, Boolean.class);
            UUID usuarioId = extraerIdUsuarioDesdeClaims(claims);
            Long versionSesion = extraerVersionSesionDesdeClaims(claims);

            if (expiracion == null || !expiracion.after(new Date()) || !Boolean.TRUE.equals(preAuth)
                    || usuarioId == null || versionSesion == null) {
                return null;
            }

            return new PreAutenticacion(usuarioId, versionSesion);
        } catch (JwtException | IllegalArgumentException e) {
            return null;
        }
    }

    public Long extraerVersionSesion(String token) {
        try {
            return extraerVersionSesionDesdeClaims(extraerClaims(token));
        } catch (JwtException | IllegalArgumentException e) {
            return null;
        }
    }

    public boolean esTokenPreAuth(String token) {
        try {
            return Boolean.TRUE.equals(extraerClaims(token).get(CLAIM_PRE_AUTH, Boolean.class));
        } catch (JwtException | IllegalArgumentException e) {
            return false;
        }
    }

    public CredencialesAcceso validarTokenAcceso(String token) {
        try {
            Claims claims = extraerClaims(token);
            Date expiracion = claims.getExpiration();
            String email = claims.getSubject();
            UUID idUsuario = extraerIdUsuarioDesdeClaims(claims);
            Boolean preAuth = claims.get(CLAIM_PRE_AUTH, Boolean.class);

            Long versionSesion = extraerVersionSesionDesdeClaims(claims);
            if (expiracion == null || !expiracion.after(new Date()) || email == null || email.isBlank()
                    || idUsuario == null || versionSesion == null || Boolean.TRUE.equals(preAuth)) {
                return null;
            }
            return new CredencialesAcceso(idUsuario, email, versionSesion);
        } catch (JwtException | IllegalArgumentException e) {
            return null;
        }
    }

    private String generarJwt(Usuario usuario, Instant emitidoEn, Instant expiracion, boolean preAuth) {
        var builder = Jwts.builder()
                .subject(usuario.getEmail())
                .claim(CLAIM_ID_USUARIO, usuario.getIdUsuario().toString())
                .claim(CLAIM_VERSION_SESION, usuario.getVersionSesion())
                .issuedAt(Date.from(emitidoEn))
                .expiration(Date.from(expiracion));

        if (preAuth) {
            builder.claim(CLAIM_PRE_AUTH, true);
        }

        return builder
                .signWith(getSigningKey(), Jwts.SIG.HS256)
                .compact();
    }

    private Claims extraerClaims(String token) {
        return Jwts.parser()
                .verifyWith(getSigningKey())
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }

    private UUID extraerIdUsuarioDesdeClaims(Claims claims) {
        String idUsuario = claims.get(CLAIM_ID_USUARIO, String.class);
        return idUsuario == null ? null : UUID.fromString(idUsuario);
    }

    private Long extraerVersionSesionDesdeClaims(Claims claims) {
        Object valor = claims.get(CLAIM_VERSION_SESION);
        // No convertir texto ni decimales: la versión firmada debe ser un entero no negativo.
        if (valor instanceof Integer || valor instanceof Long) {
            long version = ((Number) valor).longValue();
            return version >= 0 ? version : null;
        }
        return null;
    }

    private void validarUsuarioParaToken(Usuario usuario) {
        if (usuario == null || usuario.getEmail() == null || usuario.getIdUsuario() == null
                || usuario.getVersionSesion() < 0) {
            throw new IllegalArgumentException("El usuario no es valido para generar un token");
        }
    }

    private SecretKey getSigningKey() {
        return Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    }

    /** Identidad y versión leídas del mismo JWT firmado, aún pendientes de contrastar con la cuenta. */
    public record PreAutenticacion(UUID usuarioId, long versionSesion) {
    }

    /** Datos del JWT de acceso firmado, pendientes de contrastar con la cuenta actual. */
    public record CredencialesAcceso(UUID usuarioId, String email, long versionSesion) {
    }

    public record TokenAcceso(String token, Instant expiraEn) {
    }
}
