package com.MisMascotas.backend.Security;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.mock;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;
import java.util.stream.Stream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.test.util.ReflectionTestUtils;

import com.MisMascotas.backend.Entity.Usuario;
import com.MisMascotas.backend.Repository.UsuarioRepository;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;

class JwtServiceTests {
    private static final String SECRETO = "secreto-ficticio-unitario-con-mas-de-treinta-y-dos-caracteres";
    private JwtService jwt;
    private Usuario usuario;

    @BeforeEach
    void preparar() {
        jwt = new JwtService(mock(UsuarioRepository.class));
        ReflectionTestUtils.setField(jwt, "secret", SECRETO);
        ReflectionTestUtils.setField(jwt, "minutosExpiracionAccessToken", 15L);
        ReflectionTestUtils.setField(jwt, "minutosExpiracionPreAuth", 10L);
        usuario = new Usuario();
        usuario.setIdUsuario(UUID.randomUUID());
        usuario.setEmail("version-sesion@example.test");
    }

    @ParameterizedTest
    @ValueSource(longs = {0L, 7L, 2147483648L, Long.MAX_VALUE})
    void ambosTiposFirmanLaVersionExactaSinCambiarLasDuraciones(long version) {
        usuario.setVersionSesion(version);
        var acceso = jwt.generarTokenAcceso(usuario);
        String preAuth = jwt.generarTokenPreAuth(usuario);
        var clave = Keys.hmacShaKeyFor(SECRETO.getBytes(StandardCharsets.UTF_8));
        var claimsAcceso = Jwts.parser().verifyWith(clave).build().parseSignedClaims(acceso.token()).getPayload();
        var claimsPreAuth = Jwts.parser().verifyWith(clave).build().parseSignedClaims(preAuth).getPayload();

        assertThat(((Number) claimsAcceso.get("versionSesion")).longValue()).isEqualTo(version);
        assertThat(((Number) claimsPreAuth.get("versionSesion")).longValue()).isEqualTo(version);
        assertThat(jwt.extraerVersionSesion(acceso.token())).isEqualTo(version);
        assertThat(jwt.validarTokenAcceso(acceso.token()))
                .isEqualTo(new JwtService.CredencialesAcceso(usuario.getIdUsuario(), usuario.getEmail(), version));
        assertThat(jwt.validarTokenAcceso(preAuth)).isNull();
        assertThat(jwt.validarTokenPreAuth(preAuth))
                .isEqualTo(new JwtService.PreAutenticacion(usuario.getIdUsuario(), version));
        assertThat(claimsAcceso.get("pre_auth")).isNull();
        assertThat(claimsPreAuth.get("pre_auth")).isEqualTo(true);
        assertThat(claimsAcceso.getExpiration().getTime() - claimsAcceso.getIssuedAt().getTime()).isEqualTo(900_000L);
        assertThat(claimsPreAuth.getExpiration().getTime() - claimsPreAuth.getIssuedAt().getTime()).isEqualTo(600_000L);
        assertThat(claimsAcceso.getExpiration().toInstant()).isEqualTo(acceso.expiraEn().truncatedTo(java.time.temporal.ChronoUnit.SECONDS));
    }

    @ParameterizedTest
    @MethodSource("versionesInvalidas")
    void versionAusenteONoEnteraNoSeConvierteACero(Object valor) {
        String token = firmar(valor, true, Instant.now().plusSeconds(600), SECRETO);
        assertThat(jwt.extraerVersionSesion(token)).isNull();
        assertThat(jwt.validarTokenPreAuth(token)).isNull();
    }

    static Stream<Object> versionesInvalidas() {
        return Stream.of(null, "0", 0.0, -1L, true, new BigInteger("9223372036854775808"));
    }

    @Test
    void versionNoPermiteUsarUnTokenDeAccesoComoPreautenticacion() {
        assertThat(jwt.validarTokenPreAuth(jwt.generarToken(usuario))).isNull();
    }

    @Test
    void versionNoPermiteUsarUnTokenVencidoOConFirmaIncorrecta() {
        assertThat(jwt.validarTokenPreAuth(firmar(0L, true, Instant.now().minusSeconds(1), SECRETO))).isNull();
        String otroSecreto = "otro-secreto-ficticio-unitario-con-mas-de-treinta-y-dos-caracteres";
        String falso = firmar(0L, true, Instant.now().plusSeconds(600), otroSecreto);
        assertThat(jwt.validarTokenPreAuth(falso)).isNull();
        assertThat(jwt.extraerVersionSesion(falso)).isNull();
    }

    @Test
    void noSeEmitenCredencialesConVersionNegativa() {
        usuario.setVersionSesion(-1L);
        assertThatThrownBy(() -> jwt.generarTokenAcceso(usuario)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> jwt.generarTokenPreAuth(usuario)).isInstanceOf(IllegalArgumentException.class);
    }

    private String firmar(Object version, boolean preAuth, Instant expiracion, String secreto) {
        var builder = Jwts.builder().subject(usuario.getEmail())
                .claim("idUsuario", usuario.getIdUsuario().toString()).claim("pre_auth", preAuth)
                .expiration(Date.from(expiracion));
        if (version != null) builder.claim("versionSesion", version);
        return builder.signWith(Keys.hmacShaKeyFor(secreto.getBytes(StandardCharsets.UTF_8))).compact();
    }
}
