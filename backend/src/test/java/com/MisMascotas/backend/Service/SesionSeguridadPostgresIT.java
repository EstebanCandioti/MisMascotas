package com.MisMascotas.backend.Service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import com.MisMascotas.backend.Controller.UsuarioController;
import com.MisMascotas.backend.Entity.RefreshToken;
import com.MisMascotas.backend.Entity.Usuario;
import com.MisMascotas.backend.Repository.RefreshTokenRepository;
import com.MisMascotas.backend.Repository.UsuarioRepository;
import com.MisMascotas.backend.Security.JwtService;
import com.MisMascotas.backend.Service.RefreshTokenService.RefreshTokenEmitido;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import tools.jackson.databind.json.JsonMapper;

/** Peticiones con JWT reales, cadena de seguridad y PostgreSQL descartable; no usa QA. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("ci")
@Testcontainers
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class SesionSeguridadPostgresIT {
    @Container
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17.6")
            .withDatabaseName("sesiones_seguridad").withUsername("qa_ci").withPassword("clave-ficticia-exclusiva-ci");

    @DynamicPropertySource
    static void configurarBase(DynamicPropertyRegistry propiedades) {
        propiedades.add("spring.datasource.url", postgres::getJdbcUrl);
        propiedades.add("spring.datasource.username", postgres::getUsername);
        propiedades.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired MockMvc mvc;
    @Autowired UsuarioRepository usuarios;
    @Autowired JwtService jwt;
    @Autowired RefreshTokenService sesiones;
    @Autowired JdbcTemplate sql;
    @Autowired JsonMapper json;
    @Autowired PlatformTransactionManager transacciones;
    @MockitoSpyBean UsuarioController perfil;
    @MockitoSpyBean RefreshTokenRepository refresh;
    @MockitoBean EmailService correo;
    @Value("${jwt.secret}") String secreto;
    Usuario usuario;
    String acceso;

    @BeforeEach
    void preparar() {
        usuario = new Usuario();
        usuario.setNombre("Prueba de seguridad de sesiones");
        usuario.setEmail("sesion-" + UUID.randomUUID() + "@example.test");
        usuario.setPasswordHash("hash-ficticio-no-utilizado-para-login");
        usuario.setActivo(true);
        usuario.setEsPremium(false);
        usuario = usuarios.saveAndFlush(usuario);
        acceso = jwt.generarToken(usuario);
    }

    @ParameterizedTest
    @ValueSource(longs = {0L, 7L})
    void cuentaActivaYVersionActualEjecutanElControlador(long version) throws Exception {
        usuario.setVersionSesion(version);
        usuario = usuarios.saveAndFlush(usuario);
        acceso = jwt.generarToken(usuario);
        assertThat(consultarPerfil(acceso).getResponse().getStatus()).isEqualTo(200);
        verify(perfil).obtenerPerfil(any());
    }

    @Test
    void cuentaInactivaRechazaElJwtSinEjecutarElControlador() throws Exception {
        sql.update("UPDATE usuario SET activo=false WHERE id_usuario=?", usuario.getIdUsuario());
        assertRechazoFiltro(acceso);
    }

    @Test
    void cuentaEliminadaRechazaElJwtEnLugarDeProducirUnErrorInterno() throws Exception {
        usuarios.deleteById(usuario.getIdUsuario());
        assertRechazoFiltro(acceso);
    }

    @Test
    void versionAnteriorSeRechazaAunqueLaCuentaEsteActiva() throws Exception {
        sql.update("UPDATE usuario SET version_sesion=1 WHERE id_usuario=?", usuario.getIdUsuario());
        assertRechazoFiltro(acceso);
    }

    @Test
    void reactivarNoVuelveAAdmitirElAccessTokenDeLaGeneracionAnterior() throws Exception {
        // Preparación controlada; la operación completa de desactivación se implementa en SES-06.
        sql.update("UPDATE usuario SET activo=false, version_sesion=1 WHERE id_usuario=?", usuario.getIdUsuario());
        sql.update("UPDATE usuario SET activo=true WHERE id_usuario=?", usuario.getIdUsuario());
        assertRechazoFiltro(acceso);
        usuario = usuarios.findById(usuario.getIdUsuario()).orElseThrow();
        assertThat(consultarPerfil(jwt.generarToken(usuario)).getResponse().getStatus()).isEqualTo(200);
        verify(perfil).obtenerPerfil(any());
    }

    @ParameterizedTest
    @ValueSource(strings = {"SIN_VERSION", "VERSION_FUTURA", "VERSION_TEXTO", "VERSION_NEGATIVA", "VERSION_DECIMAL",
            "ID_INEXISTENTE", "ID_INVALIDO", "EMAIL_DISTINTO", "VENCIDO", "FIRMA_INVALIDA", "PREAUTENTICACION", "OPACO", "SIN_TOKEN"})
    void credencialesInvalidasNoLleganAlControlador(String caso) throws Exception {
        assertRechazoFiltro(tokenParaCaso(caso));
    }

    @Test
    void idYEmailDeDosCuentasExistentesNoSePuedenMezclar() throws Exception {
        Usuario otro = new Usuario();
        otro.setNombre("Otra cuenta"); otro.setEmail("otra-" + UUID.randomUUID() + "@example.test");
        otro.setPasswordHash("hash-ficticio"); otro.setActivo(true);
        otro = usuarios.saveAndFlush(otro);
        assertRechazoFiltro(firmar(otro.getEmail(), usuario.getIdUsuario().toString(), 0L, false,
                Instant.now().plusSeconds(600), secreto));
    }

    @Test
    void cuentaActivaRotaElRefreshYEmiteUnAccessTokenUtilizable() throws Exception {
        usuario.setVersionSesion(7L);
        usuario = usuarios.saveAndFlush(usuario);
        var original = sesiones.emitirParaUsuario(usuario);
        var respuesta = renovar(original.token()).getResponse();
        assertThat(respuesta.getStatus()).isEqualTo(200);
        var cuerpo = json.readTree(respuesta.getContentAsString());
        assertThat(cuerpo.path("refreshToken").asText()).isNotEqualTo(original.token()).isNotBlank();
        assertThat(cuerpo.path("tipo").asText()).isEqualTo("Bearer");
        assertThat(cuerpo.path("accessTokenExpiraEn").asText()).isNotBlank();
        assertThat(jwt.extraerVersionSesion(cuerpo.path("accessToken").asText())).isEqualTo(7L);
        assertThat(consultarPerfil(cuerpo.path("accessToken").asText()).getResponse().getStatus()).isEqualTo(200);
        var estadoOriginal = estadoRefresh(original);
        assertThat(estadoOriginal.get("revocado_en")).isNotNull();
        assertThat(estadoOriginal.get("reemplazado_por")).isNotNull();
        assertThat(cantidadRefresh()).isEqualTo(2);
        assertThat(cantidadActivos()).isEqualTo(1);
    }

    @Test
    void cuentaInactivaNoRotaNiModificaElRefresh() throws Exception {
        var original = sesiones.emitirParaUsuario(usuario);
        sql.update("UPDATE usuario SET activo=false WHERE id_usuario=?", usuario.getIdUsuario());
        var antes = estadoRefresh(original);
        assertError401(renovar(original.token()));
        assertThat(estadoRefresh(original)).isEqualTo(antes);
        assertThat(cantidadRefresh()).isEqualTo(1);
    }

    @Test
    void refreshVencidoNoEmiteReemplazo() throws Exception {
        var original = sesiones.emitirParaUsuario(usuario);
        sql.update("UPDATE refresh_token SET expira_en=? WHERE id_refresh_token=?",
                java.sql.Timestamp.from(Instant.now().minusSeconds(1)), original.entidad().getIdRefreshToken());
        var antes = estadoRefresh(original);
        assertError401(renovar(original.token()));
        assertThat(estadoRefresh(original)).isEqualTo(antes);
        assertThat(cantidadRefresh()).isEqualTo(1);
    }

    @Test
    void refreshDesconocidoNoCreaSesiones() throws Exception {
        assertError401(renovar("valor-opaco-inexistente"));
        assertThat(cantidadRefresh()).isZero();
    }

    @Test
    void reutilizarElRefreshRotadoConservaLaRevocacionDeTodasLasSesiones() throws Exception {
        var original = sesiones.emitirParaUsuario(usuario);
        sesiones.emitirParaUsuario(usuario);
        assertThat(renovar(original.token()).getResponse().getStatus()).isEqualTo(200);
        assertThat(cantidadActivos()).isEqualTo(2);
        assertError401(renovar(original.token()));
        assertThat(cantidadActivos()).isZero();
        assertThat(cantidadRefresh()).isEqualTo(3);
    }

    @Test
    void falloAlGuardarElReemplazoDejaElRefreshOriginalUtilizable() throws Exception {
        var original = sesiones.emitirParaUsuario(usuario);
        var antes = estadoRefresh(original);
        doThrow(new IllegalStateException("Fallo simulado del reemplazo")).when(refresh).save(any(RefreshToken.class));
        assertThat(renovar(original.token()).getResponse().getStatus()).isEqualTo(500);
        assertThat(estadoRefresh(original)).isEqualTo(antes);
        assertThat(cantidadRefresh()).isEqualTo(1);
        reset(refresh);
        assertThat(renovar(original.token()).getResponse().getStatus()).isEqualTo(200);
    }

    @Test
    void renovarNoExigeUnAccessTokenVigente() throws Exception {
        var original = sesiones.emitirParaUsuario(usuario);
        String vencido = tokenParaCaso("VENCIDO");
        var respuesta = mvc.perform(post("/auth/refresh").servletPath("/auth/refresh")
                .header("Authorization", "Bearer " + vencido).contentType("application/json")
                .content(json.writeValueAsString(java.util.Map.of("refreshToken", original.token())))).andReturn();
        assertThat(respuesta.getResponse().getStatus()).isEqualTo(200);
    }

    @Test
    void cuentaBloqueadaPorDesactivacionSeConsultaAntesDeBloquearElRefresh() throws Exception {
        var original = sesiones.emitirParaUsuario(usuario);
        var resultado = new AtomicReference<java.util.concurrent.Future<MvcResult>>();
        try (var hilos = Executors.newSingleThreadExecutor()) {
            new TransactionTemplate(transacciones).executeWithoutResult(estado -> {
                sql.queryForObject("SELECT version_sesion FROM usuario WHERE id_usuario=? FOR UPDATE", Long.class, usuario.getIdUsuario());
                resultado.set(hilos.submit(() -> renovar(original.token())));
                esperarConsultaDeCuentaBloqueada();
                assertThat(resultado.get().isDone()).isFalse();
                // Si refresh hubiera bloqueado primero su fila, NOWAIT fallaría aquí.
                assertThat(sql.queryForObject("SELECT id_refresh_token FROM refresh_token WHERE id_refresh_token=? FOR UPDATE NOWAIT",
                        UUID.class, original.entidad().getIdRefreshToken())).isEqualTo(original.entidad().getIdRefreshToken());
                sql.update("UPDATE usuario SET activo=false, version_sesion=version_sesion+1 WHERE id_usuario=?", usuario.getIdUsuario());
                sql.update("UPDATE refresh_token SET revocado_en=now() WHERE usuario_id=? AND revocado_en IS NULL", usuario.getIdUsuario());
            });
            assertError401(resultado.get().get(10, TimeUnit.SECONDS));
        }
        assertThat(cantidadRefresh()).isEqualTo(1);
        assertThat(cantidadActivos()).isZero();
        assertThat(estadoRefresh(original).get("reemplazado_por")).isNull();
    }

    private void esperarConsultaDeCuentaBloqueada() {
        long limite = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (System.nanoTime() < limite) {
            // pg_stat_activity conserva una instantánea por transacción; renovarla en cada consulta.
            sql.execute("SELECT pg_stat_clear_snapshot()");
            int esperando = sql.queryForObject("SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() "
                    + "AND pid<>pg_backend_pid() AND wait_event_type='Lock' AND query LIKE '%usuario%'", Integer.class);
            if (esperando > 0) return;
            try { Thread.sleep(10); }
            catch (InterruptedException ex) { Thread.currentThread().interrupt(); throw new AssertionError(ex); }
        }
        throw new AssertionError("La renovación no llegó al bloqueo de la cuenta");
    }

    private void assertRechazoFiltro(String token) throws Exception {
        assertError401(consultarPerfil(token));
        verifyNoInteractions(perfil);
    }

    private void assertError401(MvcResult resultado) throws Exception {
        assertThat(resultado.getResponse().getStatus()).isEqualTo(401);
        var error = json.readTree(resultado.getResponse().getContentAsString());
        assertThat(error.path("codigo").asText()).isEqualTo("NO_AUTENTICADO");
        assertThat(error.path("mensaje").asText()).isNotBlank();
        assertThat(error.path("timestamp").asText()).isNotBlank();
        assertThat(error.has("accessToken")).isFalse();
        assertThat(error.has("refreshToken")).isFalse();
    }

    private MvcResult consultarPerfil(String token) throws Exception {
        var peticion = get("/usuario/me").servletPath("/usuario/me");
        if (token != null) peticion.header("Authorization", "Bearer " + token);
        return mvc.perform(peticion).andReturn();
    }

    private MvcResult renovar(String token) throws Exception {
        return mvc.perform(post("/auth/refresh").servletPath("/auth/refresh").contentType("application/json")
                .content(json.writeValueAsString(java.util.Map.of("refreshToken", token)))).andReturn();
    }

    private java.util.Map<String, Object> estadoRefresh(RefreshTokenEmitido original) {
        return sql.queryForMap("SELECT * FROM refresh_token WHERE id_refresh_token=?", original.entidad().getIdRefreshToken());
    }

    private int cantidadRefresh() {
        return sql.queryForObject("SELECT count(*) FROM refresh_token WHERE usuario_id=?", Integer.class, usuario.getIdUsuario());
    }

    private int cantidadActivos() {
        return sql.queryForObject("SELECT count(*) FROM refresh_token WHERE usuario_id=? AND revocado_en IS NULL", Integer.class, usuario.getIdUsuario());
    }

    private String tokenParaCaso(String caso) {
        String email=usuario.getEmail(), id=usuario.getIdUsuario().toString(), firma=secreto;
        Object version=0L;
        Instant vencimiento=Instant.now().plusSeconds(600);
        switch (caso) {
            case "SIN_TOKEN": return null;
            case "OPACO": return "cadena-opaca-no-jwt";
            case "PREAUTENTICACION": return jwt.generarTokenPreAuth(usuario);
            case "SIN_VERSION": version=null; break;
            case "VERSION_FUTURA": version=1L; break;
            case "VERSION_TEXTO": version="0"; break;
            case "VERSION_NEGATIVA": version=-1L; break;
            case "VERSION_DECIMAL": version=0.0; break;
            case "ID_INEXISTENTE": id=UUID.randomUUID().toString(); break;
            case "ID_INVALIDO": id="no-es-uuid"; break;
            case "EMAIL_DISTINTO": email="otra-cuenta@example.test"; break;
            case "VENCIDO": vencimiento=Instant.now().minusSeconds(1); break;
            case "FIRMA_INVALIDA": firma="otra-clave-ficticia-con-mas-de-treinta-y-dos-caracteres"; break;
            default: throw new IllegalArgumentException("Caso no definido: " + caso);
        }
        return firmar(email, id, version, false, vencimiento, firma);
    }

    private String firmar(String email, String id, Object version, boolean preAuth, Instant vencimiento, String firma) {
        var builder=Jwts.builder().subject(email).claim("idUsuario",id).expiration(Date.from(vencimiento));
        if (preAuth) builder.claim("pre_auth",true);
        if (version != null) builder.claim("versionSesion",version);
        return builder.signWith(Keys.hmacShaKeyFor(firma.getBytes(StandardCharsets.UTF_8))).compact();
    }
}
