package com.MisMascotas.backend.Service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import com.MisMascotas.backend.Entity.RefreshToken;
import com.MisMascotas.backend.Entity.Usuario;
import com.MisMascotas.backend.Repository.RefreshTokenRepository;
import com.MisMascotas.backend.Repository.UsuarioRepository;
import com.MisMascotas.backend.Security.JwtService;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** Casos HTTP que también se ejecutan sin cambios contra la base anterior a los límites. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("ci")
@Testcontainers
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class LimitesDosFactoresPostgresIT {
    @Container static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17.6")
            .withDatabaseName("limites_2fa").withUsername("qa_ci").withPassword("clave-ficticia-exclusiva-ci");
    @DynamicPropertySource static void base(DynamicPropertyRegistry p) {
        p.add("spring.datasource.url", postgres::getJdbcUrl);
        p.add("spring.datasource.username", postgres::getUsername);
        p.add("spring.datasource.password", postgres::getPassword);
    }
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate sql;
    @Autowired UsuarioRepository usuarios;
    @Autowired PasswordEncoder codificador;
    @Autowired JwtService jwt;
    @MockitoBean EmailService correo;
    @MockitoBean Clock reloj;
    @MockitoSpyBean RefreshTokenRepository refresh;
    Usuario usuario;
    UUID idCodigo;
    String token;
    String columnaIntentos;

    @BeforeEach void preparar() {
        Instant ahora = Instant.now().truncatedTo(ChronoUnit.MICROS);
        when(reloj.instant()).thenReturn(ahora);
        usuario = new Usuario();
        usuario.setNombre("Regresión de límites 2FA");
        usuario.setEmail(UUID.randomUUID() + "@example.test");
        usuario.setPasswordHash(codificador.encode("Clave-ficticia-2FA!"));
        usuario.setActivo(true); usuario.setEsPremium(false);
        usuario = usuarios.saveAndFlush(usuario);
        idCodigo = UUID.randomUUID();
        sql.update("INSERT INTO codigo_verificacion(id_codigo,usuario_id,codigo,creado_en,expira_en,usado) VALUES (?,?,'123456',?,?,false)",
                idCodigo, usuario.getIdUsuario(), java.sql.Timestamp.from(ahora), java.sql.Timestamp.from(ahora.plusSeconds(600)));
        token = jwt.generarTokenPreAuth(usuario);
        // Solo adapta la lectura al renombrado de V14; ninguna aserción depende de la versión.
        boolean v14 = sql.queryForObject("SELECT count(*) FROM information_schema.columns WHERE table_name='codigo_verificacion' AND column_name='intentos_verificacion'", Integer.class) == 1;
        columnaIntentos = v14 ? "intentos_verificacion" : "intentos_fallidos";
    }

    @Test void cincoFallosImpidenUnSextoIntentoAunqueElValorSeaCorrecto() throws Exception {
        for (int i = 0; i < 5; i++) assertThat(verificar("654321")).isEqualTo(400);
        assertThat(verificar("123456")).isEqualTo(400);
        assertThat(intentos()).isEqualTo(5);
        assertThat(sesiones()).isZero();
    }

    @Test void veinteFallosConcurrentesNoSuperanCincoReservas() throws Exception {
        var preparados = new CountDownLatch(20);
        var salir = new CountDownLatch(1);
        try (var hilos = Executors.newFixedThreadPool(20)) {
            var pendientes = new ArrayList<java.util.concurrent.Future<Integer>>();
            for (int i = 0; i < 20; i++) pendientes.add(hilos.submit(() -> {
                preparados.countDown(); salir.await(); return verificar("654321");
            }));
            assertThat(preparados.await(10, TimeUnit.SECONDS)).isTrue(); salir.countDown();
            for (var pendiente : pendientes) assertThat(pendiente.get(30, TimeUnit.SECONDS)).isEqualTo(400);
        }
        assertThat(intentos()).isEqualTo(5);
        assertThat(sesiones()).isZero();
    }

    @Test void falloDeSesionConservaUnaReservaSinConsumirElCodigo() throws Exception {
        doThrow(new IllegalStateException("Fallo forzado de refresh")).when(refresh).save(any(RefreshToken.class));
        assertThat(verificar("123456")).isEqualTo(500);
        assertThat(sql.queryForObject("SELECT usado FROM codigo_verificacion WHERE id_codigo=?", Boolean.class, idCodigo)).isFalse();
        assertThat(intentos()).isEqualTo(1);
        assertThat(sesiones()).isZero();
    }

    @Test void repetirLoginAntesDeUnMinutoDevuelve429YNoEmiteOtroCodigo() throws Exception {
        var respuesta = mvc.perform(post("/auth/login").servletPath("/auth/login").contentType("application/json")
                .content("{\"email\":\"" + usuario.getEmail() + "\",\"password\":\"Clave-ficticia-2FA!\"}")).andReturn().getResponse();
        assertThat(respuesta.getStatus()).isEqualTo(429);
        assertThat(respuesta.getHeader("Retry-After")).isEqualTo("60");
        assertThat(sql.queryForObject("SELECT count(*) FROM codigo_verificacion WHERE usuario_id=?", Integer.class, usuario.getIdUsuario())).isEqualTo(1);
        verifyNoInteractions(correo);
    }

    private int verificar(String codigo) throws Exception {
        return mvc.perform(post("/auth/verificar-codigo").servletPath("/auth/verificar-codigo")
                .header("Authorization", "Bearer " + token).contentType("application/json")
                .content("{\"codigo\":\"" + codigo + "\"}")).andReturn().getResponse().getStatus();
    }
    private int intentos() { return sql.queryForObject("SELECT " + columnaIntentos + " FROM codigo_verificacion WHERE id_codigo=?", Integer.class, idCodigo); }
    private int sesiones() { return sql.queryForObject("SELECT count(*) FROM refresh_token WHERE usuario_id=?", Integer.class, usuario.getIdUsuario()); }
}
