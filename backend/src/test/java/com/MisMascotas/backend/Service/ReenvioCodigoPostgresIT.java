package com.MisMascotas.backend.Service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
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
import org.springframework.mock.web.MockHttpServletResponse;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import com.MisMascotas.backend.Entity.CodigoVerificacion;
import com.MisMascotas.backend.Entity.Usuario;
import com.MisMascotas.backend.Repository.CodigoVerificacionRepository;
import com.MisMascotas.backend.Repository.UsuarioRepository;
import com.MisMascotas.backend.Security.JwtService;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import tools.jackson.databind.json.JsonMapper;

/** Reenvío por HTTP con seguridad real y PostgreSQL descartable; no modifica QA. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("ci")
@Testcontainers
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class ReenvioCodigoPostgresIT {
    @Container
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17.6")
            .withDatabaseName("reenvio_2fa").withUsername("qa_ci").withPassword("clave-ficticia-exclusiva-ci");

    @DynamicPropertySource
    static void configurarBase(DynamicPropertyRegistry propiedades) {
        propiedades.add("spring.datasource.url", postgres::getJdbcUrl);
        propiedades.add("spring.datasource.username", postgres::getUsername);
        propiedades.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate sql;
    @Autowired UsuarioRepository usuarios;
    @Autowired PasswordEncoder codificador;
    @Autowired JwtService jwt;
    @Autowired JsonMapper json;
    @MockitoBean Clock reloj;
    @MockitoBean EmailService correo;
    @MockitoSpyBean CodigoVerificacionRepository codigos;
    @Value("${jwt.secret}") String secreto;
    Usuario usuario;
    UUID idCodigo;
    String token;
    Instant ahora;

    @BeforeEach
    void preparar() {
        ahora = Instant.now().truncatedTo(ChronoUnit.MICROS);
        when(reloj.instant()).thenReturn(ahora);
        usuario = new Usuario();
        usuario.setNombre("Prueba de reenvío 2FA");
        usuario.setEmail("reenvio-" + UUID.randomUUID() + "@example.test");
        usuario.setPasswordHash(codificador.encode("Clave-ficticia-2FA!"));
        usuario.setActivo(true);
        usuario = usuarios.saveAndFlush(usuario);
        idCodigo = UUID.randomUUID();
        // 000000 no puede coincidir por azar con un código emitido por el generador.
        sql.update("INSERT INTO codigo_verificacion(id_codigo,usuario_id,codigo,creado_en,expira_en,usado) VALUES (?,?,'000000',?,?,false)",
                idCodigo, usuario.getIdUsuario(), Date.from(ahora), Date.from(ahora.plusSeconds(600)));
        token = jwt.generarTokenPreAuth(usuario);
    }

    @Test
    void reenviaSinCuerpoNiCredencialesYElCodigoNuevoPermiteCrearSesion() throws Exception {
        when(reloj.instant()).thenReturn(ahora.plusSeconds(60));
        var respuesta = reenviar(token);
        assertThat(respuesta.getStatus()).isEqualTo(200);
        var cuerpo = json.readTree(respuesta.getContentAsString());
        assertThat(cuerpo.properties()).extracting(Map.Entry::getKey)
                .containsExactlyInAnyOrder("token", "tipo", "mensaje", "reenvioDisponibleEnSegundos", "intentosRestantes");
        assertThat(cuerpo.path("intentosRestantes").asInt()).isEqualTo(5);
        assertThat(cuerpo.path("reenvioDisponibleEnSegundos").asLong()).isEqualTo(300L);
        assertThat(cuerpo.path("tipo").asText()).isEqualTo("Bearer");
        assertThat(cuerpo.path("mensaje").asText()).isEqualTo("Codigo de verificacion enviado");
        String nuevoToken = cuerpo.path("token").asText();
        assertThat(jwt.validarTokenPreAuth(nuevoToken).usuarioId()).isEqualTo(usuario.getIdUsuario());
        assertThat(jwt.validarTokenPreAuth(nuevoToken).versionSesion()).isEqualTo(usuario.getVersionSesion());
        assertThat(sql.queryForObject("SELECT usado FROM codigo_verificacion WHERE id_codigo=?", Boolean.class, idCodigo)).isTrue();
        assertThat(sql.queryForObject("SELECT count(*) FROM codigo_verificacion WHERE usuario_id=? AND usado=false AND intentos_verificacion=0", Integer.class, usuario.getIdUsuario())).isEqualTo(1);
        assertThat(sesiones()).isZero();
        verify(correo).enviarCodigoVerificacion(eq(usuario.getEmail()), anyString());
        assertThat(mvc.perform(get("/usuario/me").servletPath("/usuario/me")
                .header("Authorization", "Bearer " + nuevoToken)).andReturn().getResponse().getStatus()).isEqualTo(401);
        assertThat(verificar(nuevoToken, "000000").getStatus()).isEqualTo(400);
        String nuevoCodigo = sql.queryForObject("SELECT codigo FROM codigo_verificacion WHERE usuario_id=? AND usado=false", String.class, usuario.getIdUsuario());
        assertThat(verificar(nuevoToken, nuevoCodigo).getStatus()).isEqualTo(200);
        assertThat(sesiones()).isEqualTo(1);
    }

    @ParameterizedTest
    @ValueSource(longs = {0, 59})
    void duranteLaEsperaNoHayCambiosYElCodigoVigenteTodaviaSePuedeVerificar(long segundos) throws Exception {
        when(reloj.instant()).thenReturn(ahora.plusSeconds(segundos));
        var antes = estadoCodigos();
        var respuesta = reenviar(token);
        assertError(respuesta, 429, "ESPERA_CODIGO_VERIFICACION");
        assertThat(respuesta.getHeader("Retry-After")).isEqualTo(Long.toString(60 - segundos));
        assertThat(respuesta.getHeader("Access-Control-Expose-Headers")).contains("Retry-After");
        assertThat(estadoCodigos()).isEqualTo(antes);
        assertThat(sesiones()).isZero();
        verifyNoInteractions(correo);
        assertThat(verificar(token, "000000").getStatus()).isEqualTo(200);
    }

    @ParameterizedTest
    @ValueSource(strings = {"SIN_TOKEN", "VACIO", "OPACO", "FIRMA_INVALIDA", "VENCIDO", "ACCESO", "SIN_VERSION", "VERSION_ANTERIOR", "INACTIVA", "REACTIVADA", "INEXISTENTE"})
    void credencialesInvalidasNoGeneranCodigosNiCorreos(String caso) throws Exception {
        String credencial = switch (caso) {
            case "SIN_TOKEN" -> null;
            case "VACIO" -> "";
            case "OPACO" -> "no-es-un-jwt";
            case "FIRMA_INVALIDA" -> firmar(0L, Instant.now().plusSeconds(600), secreto + "otra-clave");
            case "VENCIDO" -> firmar(0L, Instant.now().minusSeconds(1), secreto);
            case "ACCESO" -> jwt.generarToken(usuario);
            case "SIN_VERSION" -> firmar(null, Instant.now().plusSeconds(600), secreto);
            default -> token;
        };
        if (caso.equals("VERSION_ANTERIOR") || caso.equals("REACTIVADA")) {
            sql.update("UPDATE usuario SET version_sesion=version_sesion+1 WHERE id_usuario=?", usuario.getIdUsuario());
        }
        if (caso.equals("REACTIVADA")) {
            sql.update("UPDATE usuario SET activo=false WHERE id_usuario=?", usuario.getIdUsuario());
            sql.update("UPDATE usuario SET activo=true WHERE id_usuario=?", usuario.getIdUsuario());
        }
        if (caso.equals("INACTIVA")) sql.update("UPDATE usuario SET activo=false WHERE id_usuario=?", usuario.getIdUsuario());
        if (caso.equals("INEXISTENTE")) {
            sql.update("DELETE FROM codigo_verificacion WHERE usuario_id=?", usuario.getIdUsuario());
            usuarios.deleteById(usuario.getIdUsuario());
        }
        var antes = estadoCodigos();
        when(reloj.instant()).thenReturn(ahora.plusSeconds(60));
        assertError(reenviar(credencial), 401, "NO_AUTENTICADO");
        assertThat(estadoCodigos()).isEqualTo(antes);
        assertThat(sesiones()).isZero();
        verifyNoInteractions(correo);
    }

    @Test
    void loginYReenvioCompartenLaEsperaSinReiniciarla() throws Exception {
        when(reloj.instant()).thenReturn(ahora.plusSeconds(60));
        var login = mvc.perform(post("/auth/login").servletPath("/auth/login")
                .contentType("application/json").content("{\"email\":\"" + usuario.getEmail()
                        + "\",\"password\":\"Clave-ficticia-2FA!\"}")).andReturn().getResponse();
        assertThat(login.getStatus()).isEqualTo(200);
        token = json.readTree(login.getContentAsString()).path("token").asText();
        var antes = estadoCodigos();
        var bloqueado = reenviar(token);
        assertError(bloqueado, 429, "ESPERA_CODIGO_VERIFICACION");
        assertThat(bloqueado.getHeader("Retry-After")).isEqualTo("300");
        assertThat(estadoCodigos()).isEqualTo(antes);
        when(reloj.instant()).thenReturn(ahora.plusSeconds(360));
        assertThat(reenviar(token).getStatus()).isEqualTo(200);
        assertThat(estadoCodigos()).hasSize(3);
        verify(correo, times(2)).enviarCodigoVerificacion(eq(usuario.getEmail()), anyString());
    }

    @Test
    void codigoAgotadoSeReemplazaConCincoIntentosNuevosSinCrearSesion() throws Exception {
        sql.update("UPDATE codigo_verificacion SET intentos_verificacion=5 WHERE id_codigo=?", idCodigo);
        when(reloj.instant()).thenReturn(ahora.plusSeconds(60));
        assertThat(reenviar(token).getStatus()).isEqualTo(200);
        assertThat(sql.queryForObject("SELECT intentos_verificacion FROM codigo_verificacion WHERE usuario_id=? AND usado=false", Integer.class, usuario.getIdUsuario())).isZero();
        assertThat(sql.queryForObject("SELECT intentos_verificacion FROM codigo_verificacion WHERE id_codigo=?", Integer.class, idCodigo)).isEqualTo(5);
        assertThat(sesiones()).isZero();
    }

    @Test
    void falloDePersistenciaRevierteElReemplazoYNoEnviaCorreo() throws Exception {
        when(reloj.instant()).thenReturn(ahora.plusSeconds(60));
        var antes = estadoCodigos();
        doThrow(new IllegalStateException("Fallo forzado al guardar código")).when(codigos).save(any(CodigoVerificacion.class));
        assertError(reenviar(token), 500, "ERROR_INTERNO");
        assertThat(estadoCodigos()).isEqualTo(antes);
        assertThat(sesiones()).isZero();
        verifyNoInteractions(correo);
    }

    @Test
    void reenviosSimultaneosEmitenUnSoloCodigoYLosDemasRecibenEspera() throws Exception {
        when(reloj.instant()).thenReturn(ahora.plusSeconds(60));
        var preparados = new CountDownLatch(8);
        var salida = new CountDownLatch(1);
        var estados = new ArrayList<Integer>();
        try (var hilos = Executors.newFixedThreadPool(8)) {
            var pendientes = new ArrayList<java.util.concurrent.Future<Integer>>();
            for (int i = 0; i < 8; i++) pendientes.add(hilos.submit(() -> {
                preparados.countDown();
                if (!salida.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("No se liberó la carrera");
                return reenviar(token).getStatus();
            }));
            assertThat(preparados.await(10, TimeUnit.SECONDS)).isTrue();
            salida.countDown();
            for (var pendiente : pendientes) estados.add(pendiente.get(30, TimeUnit.SECONDS));
        }
        assertThat(estados).filteredOn(estado -> estado == 200).hasSize(1);
        assertThat(estados).filteredOn(estado -> estado == 429).hasSize(7);
        assertThat(estadoCodigos()).hasSize(2);
        assertThat(sql.queryForObject("SELECT count(*) FROM codigo_verificacion WHERE usuario_id=? AND usado=false", Integer.class, usuario.getIdUsuario())).isEqualTo(1);
        verify(correo).enviarCodigoVerificacion(eq(usuario.getEmail()), anyString());
    }

    @Test
    void erroresDeVerificacionInformanElPresupuestoPersistidoHastaCero() throws Exception {
        for (int intento = 1; intento <= 5; intento++) {
            var respuesta = verificar(token, "99999");
            assertError(respuesta, 400, "CODIGO_INVALIDO");
            var cuerpo = json.readTree(respuesta.getContentAsString());
            assertThat(cuerpo.properties()).extracting(Map.Entry::getKey)
                    .containsExactlyInAnyOrder("codigo", "mensaje", "timestamp", "intentosRestantes");
            assertThat(cuerpo.path("intentosRestantes").isIntegralNumber()).isTrue();
            assertThat(cuerpo.path("intentosRestantes").asInt()).isEqualTo(5 - intento);
            assertThat(sql.queryForObject("SELECT intentos_verificacion FROM codigo_verificacion WHERE id_codigo=?",
                    Integer.class, idCodigo)).isEqualTo(intento);
        }
        for (int i = 0; i < 3; i++) {
            var respuesta = verificar(token, "000000");
            assertError(respuesta, 400, "CODIGO_INVALIDO");
            assertThat(json.readTree(respuesta.getContentAsString()).path("intentosRestantes").asInt()).isZero();
        }
        assertThat(sql.queryForObject("SELECT intentos_verificacion FROM codigo_verificacion WHERE id_codigo=?",
                Integer.class, idCodigo)).isEqualTo(5);
        assertThat(sesiones()).isZero();
    }

    @Test
    void codigoConsumidoInformaCeroYLosErroresDeAutenticacionNoExponenPresupuesto() throws Exception {
        assertThat(verificar(token, "000000").getStatus()).isEqualTo(200);
        var reutilizado = verificar(token, "000000");
        assertError(reutilizado, 400, "CODIGO_INVALIDO");
        assertThat(json.readTree(reutilizado.getContentAsString()).path("intentosRestantes").asInt()).isZero();
        var sinAutorizacion = verificar("token-invalido", "000000");
        assertError(sinAutorizacion, 401, "NO_AUTENTICADO");
        assertThat(json.readTree(sinAutorizacion.getContentAsString()).has("intentosRestantes")).isFalse();
    }

    @Test
    void contadorHistoricoExcedidoNoDevuelveIntentosNegativos() throws Exception {
        sql.update("UPDATE codigo_verificacion SET intentos_verificacion=9 WHERE id_codigo=?", idCodigo);
        var respuesta = verificar(token, "000000");
        assertError(respuesta, 400, "CODIGO_INVALIDO");
        assertThat(json.readTree(respuesta.getContentAsString()).path("intentosRestantes").asInt()).isZero();
    }

    @Test
    void cadaEmisionInformaLaEsperaDeLaSiguienteYCoincideConEl429() throws Exception {
        long[] esperas = {300, 900, 3600, 3600};
        Instant emision = ahora.plusSeconds(60);
        for (long espera : esperas) {
            when(reloj.instant()).thenReturn(emision);
            var emitido = reenviar(token);
            assertThat(emitido.getStatus()).isEqualTo(200);
            var cuerpo = json.readTree(emitido.getContentAsString());
            assertThat(cuerpo.path("reenvioDisponibleEnSegundos").isIntegralNumber()).isTrue();
            assertThat(cuerpo.path("reenvioDisponibleEnSegundos").asLong()).isEqualTo(espera);
            token = cuerpo.path("token").asText();
            when(reloj.instant()).thenReturn(emision.plusSeconds(7));
            var anticipado = reenviar(token);
            assertError(anticipado, 429, "ESPERA_CODIGO_VERIFICACION");
            assertThat(anticipado.getHeader("Retry-After")).isEqualTo(Long.toString(espera - 7));
            emision = emision.plusSeconds(espera);
        }
    }

    @Test
    void registroLoginYReinicioPorExitoInformanLaEsperaInicial() throws Exception {
        var registro = mvc.perform(post("/auth/register").servletPath("/auth/register")
                .contentType("application/json").content("{\"nombre\":\"Metadatos QA\",\"email\":\""
                        + UUID.randomUUID() + "@example.test\",\"password\":\"Clave-ficticia-2FA!\"}"))
                .andReturn().getResponse();
        assertThat(registro.getStatus()).isEqualTo(200);
        assertThat(json.readTree(registro.getContentAsString()).path("reenvioDisponibleEnSegundos").asLong()).isEqualTo(60L);
        assertThat(json.readTree(registro.getContentAsString()).path("intentosRestantes").asInt()).isEqualTo(5);
        assertThat(verificar(token, "000000").getStatus()).isEqualTo(200);
        var login = mvc.perform(post("/auth/login").servletPath("/auth/login")
                .contentType("application/json").content("{\"email\":\"" + usuario.getEmail()
                        + "\",\"password\":\"Clave-ficticia-2FA!\"}")).andReturn().getResponse();
        assertThat(login.getStatus()).isEqualTo(200);
        assertThat(json.readTree(login.getContentAsString()).path("reenvioDisponibleEnSegundos").asLong()).isEqualTo(60L);
        assertThat(json.readTree(login.getContentAsString()).path("intentosRestantes").asInt()).isEqualTo(5);
    }

    @Test
    void loginTras24HorasSinEmisionInformaLaEsperaInicial() throws Exception {
        when(reloj.instant()).thenReturn(ahora.plusSeconds(86400));
        var respuesta = mvc.perform(post("/auth/login").servletPath("/auth/login")
                .contentType("application/json").content("{\"email\":\"" + usuario.getEmail()
                        + "\",\"password\":\"Clave-ficticia-2FA!\"}")).andReturn().getResponse();
        assertThat(respuesta.getStatus()).isEqualTo(200);
        assertThat(json.readTree(respuesta.getContentAsString()).path("reenvioDisponibleEnSegundos").asLong()).isEqualTo(60L);
        assertThat(json.readTree(respuesta.getContentAsString()).path("intentosRestantes").asInt()).isEqualTo(5);
    }

    @Test
    void recargarLaPantallaRecuperaElContadorSinConsumirIntentosNiEmitirCorreos() throws Exception {
        for (int intentos = 0; intentos <= 5; intentos++) {
            var antes = estadoCodigos();
            for (int recarga = 0; recarga < 2; recarga++) {
                var respuesta = consultarEstado(token);
                assertThat(respuesta.getStatus()).isEqualTo(200);
                assertThat(respuesta.getHeader("Cache-Control")).isEqualTo("no-store");
                var cuerpo = json.readTree(respuesta.getContentAsString());
                assertThat(cuerpo.properties()).extracting(Map.Entry::getKey)
                        .containsExactlyInAnyOrder("intentosRestantes", "reenvioDisponibleEnSegundos");
                assertThat(cuerpo.path("intentosRestantes").asInt()).isEqualTo(5 - intentos);
                assertThat(cuerpo.path("reenvioDisponibleEnSegundos").asLong()).isEqualTo(60L);
            }
            assertThat(estadoCodigos()).isEqualTo(antes);
            assertThat(sesiones()).isZero();
            verifyNoInteractions(correo);
            if (intentos < 5) assertThat(verificar(token, "99999").getStatus()).isEqualTo(400);
        }
    }

    @Test
    void consultaActualizaLaEsperaYElReenvioRestableceElPresupuesto() throws Exception {
        assertThat(verificar(token, "99999").getStatus()).isEqualTo(400);
        when(reloj.instant()).thenReturn(ahora.plusSeconds(20));
        var antes = estadoCodigos();
        var estado = json.readTree(consultarEstado(token).getContentAsString());
        assertThat(estado.path("intentosRestantes").asInt()).isEqualTo(4);
        assertThat(estado.path("reenvioDisponibleEnSegundos").asLong()).isEqualTo(40L);
        assertThat(estadoCodigos()).isEqualTo(antes);
        when(reloj.instant()).thenReturn(ahora.plusSeconds(60));
        var emision = reenviar(token);
        assertThat(emision.getStatus()).isEqualTo(200);
        var emitido = json.readTree(emision.getContentAsString());
        assertThat(emitido.path("intentosRestantes").asInt()).isEqualTo(5);
        token = emitido.path("token").asText();
        var nuevoEstado = consultarEstado(token);
        assertThat(nuevoEstado.getStatus()).isEqualTo(200);
        var actual = json.readTree(nuevoEstado.getContentAsString());
        assertThat(actual.path("intentosRestantes").asInt()).isEqualTo(emitido.path("intentosRestantes").asInt());
        assertThat(actual.path("reenvioDisponibleEnSegundos").asLong()).isEqualTo(emitido.path("reenvioDisponibleEnSegundos").asLong());
    }

    @ParameterizedTest
    @ValueSource(strings = {"VENCIDO", "CONSUMIDO", "SIN_CODIGO", "HISTORICO_EXCEDIDO"})
    void estadoSinCodigoUtilizableDevuelveCeroSinGenerarOtro(String caso) throws Exception {
        switch (caso) {
            case "VENCIDO" -> when(reloj.instant()).thenReturn(ahora.plusSeconds(600));
            case "CONSUMIDO" -> { assertThat(verificar(token, "000000").getStatus()).isEqualTo(200); }
            case "SIN_CODIGO" -> sql.update("DELETE FROM codigo_verificacion WHERE id_codigo=?", idCodigo);
            case "HISTORICO_EXCEDIDO" -> sql.update("UPDATE codigo_verificacion SET intentos_verificacion=9 WHERE id_codigo=?", idCodigo);
            default -> throw new IllegalArgumentException(caso);
        }
        var antes = estadoCodigos();
        int sesionesAntes = sesiones();
        var respuesta = consultarEstado(token);
        assertThat(respuesta.getStatus()).isEqualTo(200);
        assertThat(json.readTree(respuesta.getContentAsString()).path("intentosRestantes").asInt()).isZero();
        assertThat(estadoCodigos()).isEqualTo(antes);
        assertThat(sesiones()).isEqualTo(sesionesAntes);
        verifyNoInteractions(correo);
    }

    @ParameterizedTest
    @ValueSource(strings = {"SIN_TOKEN", "OPACO", "ACCESO", "VENCIDO", "SIN_VERSION", "INACTIVA", "VERSION_ANTERIOR", "INEXISTENTE"})
    void consultaDeEstadoRechazaCredencialesInvalidasSinExponerElContador(String caso) throws Exception {
        String credencial = switch (caso) {
            case "SIN_TOKEN" -> null;
            case "OPACO" -> "no-es-un-token";
            case "ACCESO" -> jwt.generarToken(usuario);
            case "VENCIDO" -> firmar(0L, Instant.now().minusSeconds(1), secreto);
            case "SIN_VERSION" -> firmar(null, Instant.now().plusSeconds(600), secreto);
            default -> token;
        };
        if (caso.equals("INACTIVA")) sql.update("UPDATE usuario SET activo=false WHERE id_usuario=?", usuario.getIdUsuario());
        if (caso.equals("VERSION_ANTERIOR")) sql.update("UPDATE usuario SET version_sesion=version_sesion+1 WHERE id_usuario=?", usuario.getIdUsuario());
        if (caso.equals("INEXISTENTE")) {
            sql.update("DELETE FROM codigo_verificacion WHERE usuario_id=?", usuario.getIdUsuario());
            usuarios.deleteById(usuario.getIdUsuario());
        }
        var antes = estadoCodigos();
        var respuesta = consultarEstado(credencial);
        assertError(respuesta, 401, "NO_AUTENTICADO");
        assertThat(json.readTree(respuesta.getContentAsString()).has("intentosRestantes")).isFalse();
        assertThat(estadoCodigos()).isEqualTo(antes);
        verifyNoInteractions(correo);
    }

    private MockHttpServletResponse consultarEstado(String credencial) throws Exception {
        var peticion = get("/auth/estado-codigo").servletPath("/auth/estado-codigo");
        if (credencial != null) peticion.header("Authorization", "Bearer " + credencial);
        return mvc.perform(peticion).andReturn().getResponse();
    }

    private MockHttpServletResponse reenviar(String credencial) throws Exception {
        var peticion = post("/auth/reenviar-codigo").servletPath("/auth/reenviar-codigo")
                .header("Origin", "http://localhost:5173");
        if (credencial != null) peticion.header("Authorization", "Bearer " + credencial);
        return mvc.perform(peticion).andReturn().getResponse();
    }

    private MockHttpServletResponse verificar(String credencial, String codigo) throws Exception {
        return mvc.perform(post("/auth/verificar-codigo").servletPath("/auth/verificar-codigo")
                .header("Authorization", "Bearer " + credencial).contentType("application/json")
                .content("{\"codigo\":\"" + codigo + "\"}")).andReturn().getResponse();
    }

    private String firmar(Long version, Instant vencimiento, String clave) {
        var constructor = Jwts.builder().subject(usuario.getEmail())
                .claim("idUsuario", usuario.getIdUsuario().toString()).claim("pre_auth", true)
                .expiration(Date.from(vencimiento));
        if (version != null) constructor.claim("versionSesion", version);
        return constructor.signWith(Keys.hmacShaKeyFor(clave.getBytes(StandardCharsets.UTF_8))).compact();
    }

    private List<Map<String, Object>> estadoCodigos() {
        return sql.queryForList("SELECT * FROM codigo_verificacion WHERE usuario_id=? ORDER BY orden_emision", usuario.getIdUsuario());
    }

    private int sesiones() {
        return sql.queryForObject("SELECT count(*) FROM refresh_token WHERE usuario_id=?", Integer.class, usuario.getIdUsuario());
    }

    private void assertError(MockHttpServletResponse respuesta, int estado, String codigo) throws Exception {
        assertThat(respuesta.getStatus()).isEqualTo(estado);
        var cuerpo = json.readTree(respuesta.getContentAsString());
        assertThat(cuerpo.path("codigo").asText()).isEqualTo(codigo);
        assertThat(cuerpo.path("mensaje").asText()).isNotBlank();
        assertThat(cuerpo.path("timestamp").asText()).isNotBlank();
    }
}
