package com.MisMascotas.backend.Service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import com.MisMascotas.backend.Entity.*;
import com.MisMascotas.backend.Repository.*;
import com.MisMascotas.backend.Security.JwtService;
import com.MisMascotas.backend.Integration.MercadoPagoGateway;

/** Binding HTTP, restricciones reales y carrera determinista sobre una base descartable. */
@SpringBootTest(properties = "spring.datasource.hikari.maximum-pool-size=8")
@AutoConfigureMockMvc
@ActiveProfiles("ci")
@Testcontainers
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class ValidacionesEntradaPostgresIT {
    @Container static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17.6")
            .withDatabaseName("validaciones_api").withUsername("qa_ci").withPassword("clave-ficticia-exclusiva-ci");
    @DynamicPropertySource static void configurar(DynamicPropertyRegistry p) {
        p.add("spring.datasource.url", postgres::getJdbcUrl);
        p.add("spring.datasource.username", postgres::getUsername);
        p.add("spring.datasource.password", postgres::getPassword);
    }
    @Autowired MockMvc http;
    @Autowired JdbcTemplate sql;
    @Autowired UsuarioRepository usuarios;
    @Autowired MascotaRepository mascotas;
    @Autowired AlbumRepository albumes;
    @Autowired AlbumMascotaRepository relaciones;
    @Autowired CodigoVerificacionRepository codigos;
    @Autowired JwtService jwt;
    @Autowired JsonMapper json;
    @Value("${jwt.secret}") String secreto;
    @MockitoBean EmailService correo;
    @MockitoBean MercadoPagoGateway proveedor;
    @MockitoBean Clock reloj;
    @MockitoSpyBean PasswordEncoder password;
    Usuario propietario;
    Mascota mascota;
    Album album;
    String acceso;
    final Instant ahora = Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS);

    @BeforeEach void preparar() {
        when(reloj.instant()).thenReturn(ahora);
        propietario = new Usuario(); propietario.setNombre("Propietario de prueba");
        propietario.setEmail("propietario-" + UUID.randomUUID() + "@example.test");
        propietario.setPasswordHash("hash-fixture"); propietario.setActivo(true); propietario.setEsPremium(true);
        propietario = usuarios.saveAndFlush(propietario);
        acceso = jwt.generarToken(propietario);
        mascota = new Mascota(); mascota.setNombre("Luna"); mascota.setEspecie("Gato"); mascota.setPropietario(propietario);
        mascota = mascotas.saveAndFlush(mascota);
        album = albumes.saveAndFlush(Album.builder().nombre("Album de prueba").creadoPor(propietario).build());
        relaciones.saveAndFlush(AlbumMascota.builder().album(album).mascota(mascota).build());
    }

    @ParameterizedTest @CsvSource({"texto,100", "emoji,10", "formato,20", "nombre,100", "email,150"})
    void limiteExactoPersisteYExcesoNoDejaEscrituras(String campo, int maximo) throws Exception {
        comprobarLimite(campo, maximo, false);
    }

    @ParameterizedTest @CsvSource({"texto,100", "emoji,10", "formato,20", "nombre,100"})
    void unicodeSeMideIgualQueCharLengthEnPostgres(String campo, int maximo) throws Exception {
        comprobarLimite(campo, maximo, true);
    }

    private void comprobarLimite(String campo, int maximo, boolean unicode) throws Exception {
        String valido = unicode ? "🐾".repeat(maximo) : valor(campo, maximo);
        var creado = llamar(ruta(campo), datos(campo, valido), esRegistro(campo) ? null : "Bearer " + acceso,
                esRegistro(campo) ? 200 : 201);
        UUID id = esRegistro(campo) ? jwt.validarTokenPreAuth(creado.get("token").asString()).usuarioId()
                : UUID.fromString(creado.get(campo.equals("formato") ? "idFoto" : "idBadge").asString());
        String tabla = esRegistro(campo) ? "usuario" : campo.equals("formato") ? "foto" : "badge";
        String clave = esRegistro(campo) ? "id_usuario" : campo.equals("formato") ? "id_foto" : "id_badge";
        assertThat(sql.queryForObject("SELECT char_length(" + campo + ") FROM " + tabla + " WHERE " + clave + "=?", Integer.class, id))
                .isEqualTo(maximo);
        var antes = estadoDatos();
        clearInvocations(correo);
        String exceso = unicode ? "🐾".repeat(maximo + 1) : valor(campo, maximo + 1);
        var rechazo = llamar(ruta(campo), datos(campo, exceso), esRegistro(campo) ? null : "Bearer " + acceso, 400);
        assertThat(rechazo.get("codigo").asString()).isEqualTo("ERROR_VALIDACION");
        assertThat(rechazo.get("mensaje").asString()).contains(campo + ":");
        assertThat(estadoDatos()).isEqualTo(antes);
        verifyNoInteractions(correo, proveedor);
    }

    @Test void emailNormalizadoEnElLimiteYDuplicadoConservanLaCuenta() throws Exception {
        String email = valor("email", 150);
        llamar("/auth/register", registro("Prueba", "  " + email.toUpperCase(Locale.ROOT) + "  ", "ClaveQa2026"), null, 200);
        var cuenta = usuarios.findByEmail(email);
        assertThat(cuenta).isNotNull();
        assertThat(cuenta.getEmail()).hasSize(150);
        var antes = estadoDatos();
        clearInvocations(correo);
        var rechazo = llamar("/auth/register", registro("Otro nombre", email, "OtraClave2026"), null, 409);
        assertThat(rechazo.get("codigo").asString()).isEqualTo("ERROR_NEGOCIO");
        assertThat(rechazo.get("mensaje").asString()).isEqualTo("El email ya esta registrado");
        assertThat(estadoDatos()).isEqualTo(antes);
        assertThat(usuarios.findByEmail(email).getNombre()).isEqualTo("Prueba");
        verifyNoInteractions(correo, proveedor);
    }

    @Test void emailDeCuentaInactivaNoSeReutilizaNiLaReactiva() throws Exception {
        sql.update("UPDATE usuario SET activo=false WHERE id_usuario=?", propietario.getIdUsuario());
        var antes = estadoDatos();
        llamar("/auth/register", registro("Otro nombre", propietario.getEmail(), "ClaveQa2026"), null, 409);
        assertThat(estadoDatos()).isEqualTo(antes);
        assertThat(sql.queryForObject("SELECT activo FROM usuario WHERE id_usuario=?", Boolean.class, propietario.getIdUsuario())).isFalse();
        verifyNoInteractions(correo, proveedor);
    }

    @Test void dosRegistrosQueSuperanLaConsultaPreviaCreanUnaSolaCuenta() throws Exception {
        String email = "carrera-" + UUID.randomUUID() + "@example.test";
        String clave = "ClaveCarreraApi2026";
        var preparados = new CountDownLatch(2);
        var salida = new CountDownLatch(1);
        doAnswer(i -> {
            // encode ocurre después de existsByEmail: ambos deben haber visto que el email no existía.
            preparados.countDown();
            if (!salida.await(15, TimeUnit.SECONDS)) throw new IllegalStateException("No se libero la carrera de prueba");
            return i.callRealMethod();
        }).when(password).encode(clave);
        try (var hilos = Executors.newFixedThreadPool(2)) {
            var primero = hilos.submit(() -> registrar(registro("Primero", email, clave)));
            var segundo = hilos.submit(() -> registrar(registro("Segundo", "  " + email.toUpperCase(Locale.ROOT) + "  ", clave)));
            try { assertThat(preparados.await(15, TimeUnit.SECONDS)).isTrue(); }
            finally { salida.countDown(); }
            var resultados = List.of(primero.get(30, TimeUnit.SECONDS), segundo.get(30, TimeUnit.SECONDS));
            assertThat(resultados.stream().map(r -> r.getResponse().getStatus()).sorted().toList()).containsExactly(200, 409);
            var rechazado = resultados.stream().filter(r -> r.getResponse().getStatus() == 409).findFirst().orElseThrow();
            assertThat(json.readTree(rechazado.getResponse().getContentAsString()).get("codigo").asString()).isEqualTo("ERROR_NEGOCIO");
        }
        var cuenta = usuarios.findByEmail(email);
        assertThat(sql.queryForObject("SELECT count(*) FROM usuario WHERE email=?", Long.class, email)).isEqualTo(1);
        assertThat(sql.queryForObject("SELECT count(*) FROM codigo_verificacion WHERE usuario_id=?", Long.class, cuenta.getIdUsuario())).isEqualTo(1);
        assertThat(sql.queryForObject("SELECT count(*) FROM log_auditoria WHERE actor_id=? AND tipo_accion='CREATE'", Long.class, cuenta.getIdUsuario())).isEqualTo(1);
        assertThat(sql.queryForObject("SELECT count(*) FROM refresh_token WHERE usuario_id=?", Long.class, cuenta.getIdUsuario())).isZero();
        verify(correo, times(1)).enviarCodigoVerificacion(eq(email), matches("[0-9]{6}"));
        verifyNoInteractions(proveedor);
    }

    @Test void otraRestriccionDeBaseConservaEl500YNoEmiteCodigo() throws Exception {
        sql.execute("ALTER TABLE usuario ADD CONSTRAINT prueba_api07_nombre CHECK (nombre <> 'FalloAPI07')");
        try {
            var antes = estadoDatos();
            var rechazo = llamar("/auth/register", registro("FalloAPI07", "fallo-" + UUID.randomUUID() + "@example.test", "ClaveQa2026"), null, 500);
            assertThat(rechazo.get("codigo").asString()).isEqualTo("ERROR_INTERNO");
            assertThat(rechazo.get("mensaje").asString()).isEqualTo("Ocurrio un error inesperado");
            assertThat(estadoDatos()).isEqualTo(antes);
            verifyNoInteractions(correo, proveedor);
        } finally { sql.execute("ALTER TABLE usuario DROP CONSTRAINT prueba_api07_nombre"); }
    }

    @ParameterizedTest @ValueSource(strings = {"AUSENTE", "BASIC", "BEARER_VACIO", "SIN_ESQUEMA", "MALFORMADO", "FIRMA",
            "VENCIDO", "ACCESO", "VERSION_ANTERIOR", "SIN_VERSION", "INACTIVA", "INEXISTENTE"})
    void preautenticacionRechazadaNoReservaNiCreaSesion(String caso) throws Exception {
        var codigo = nuevoCodigo();
        String token = jwt.generarTokenPreAuth(propietario);
        String cabecera = "Bearer " + token;
        switch (caso) {
            case "AUSENTE" -> cabecera = null;
            case "BASIC" -> cabecera = "Basic credencial";
            case "BEARER_VACIO" -> cabecera = "Bearer ";
            case "SIN_ESQUEMA" -> cabecera = token;
            case "MALFORMADO" -> cabecera = "Bearer no-es-un-jwt";
            case "FIRMA" -> cabecera = "Bearer " + firmado(ahora.plusSeconds(600), "otra-clave-ficticia-larga-para-api-08", true);
            case "VENCIDO" -> cabecera = "Bearer " + firmado(ahora.minusSeconds(60), secreto, true);
            case "ACCESO" -> cabecera = "Bearer " + acceso;
            case "VERSION_ANTERIOR" -> sql.update("UPDATE usuario SET version_sesion=1 WHERE id_usuario=?", propietario.getIdUsuario());
            case "SIN_VERSION" -> cabecera = "Bearer " + firmado(ahora.plusSeconds(600), secreto, false);
            case "INACTIVA" -> sql.update("UPDATE usuario SET activo=false WHERE id_usuario=?", propietario.getIdUsuario());
            case "INEXISTENTE" -> {
                var inexistente = new Usuario(); inexistente.setIdUsuario(UUID.randomUUID()); inexistente.setEmail("ausente@example.test");
                cabecera = "Bearer " + jwt.generarTokenPreAuth(inexistente);
            }
            default -> throw new IllegalArgumentException("Caso de prueba desconocido");
        }
        var antes = estadoDatos();
        var rechazo = llamar("/auth/verificar-codigo", Map.of("codigo", "123456"), cabecera, 401);
        assertThat(rechazo.get("codigo").asString()).isEqualTo("NO_AUTENTICADO");
        assertThat(rechazo.get("mensaje").asString()).isEqualTo("Credenciales invalidas");
        assertThat(rechazo.size()).isEqualTo(3);
        assertThat(estadoDatos()).isEqualTo(antes);
        var guardado = codigos.findById(codigo.getIdCodigo()).orElseThrow();
        assertThat(guardado.getIntentosVerificacion()).isZero();
        assertThat(guardado.getUsado()).isFalse();
        assertThat(guardado.getVerificadoEn()).isNull();
        verifyNoInteractions(correo, proveedor);
    }

    @Test void verificacionValidaConservaLaSesionYElConsumoAtomico() throws Exception {
        var codigo = nuevoCodigo();
        var sesion = llamar("/auth/verificar-codigo", Map.of("codigo", "123456"), "Bearer " + jwt.generarTokenPreAuth(propietario), 200);
        assertThat(sesion.get("accessToken").asString()).isNotBlank();
        assertThat(sesion.get("refreshToken").asString()).isNotBlank();
        assertThat(sesion.get("tipo").asString()).isEqualTo("Bearer");
        var consumido = codigos.findById(codigo.getIdCodigo()).orElseThrow();
        assertThat(consumido.getUsado()).isTrue();
        assertThat(consumido.getIntentosVerificacion()).isEqualTo(1);
        assertThat(sql.queryForObject("SELECT count(*) FROM refresh_token WHERE usuario_id=?", Long.class, propietario.getIdUsuario())).isEqualTo(1);
    }

    @Test void codigoIncorrectoConPreautenticacionValidaSigueSiendo400YGastaUnIntento() throws Exception {
        var codigo = nuevoCodigo();
        var rechazo = llamar("/auth/verificar-codigo", Map.of("codigo", "654321"), "Bearer " + jwt.generarTokenPreAuth(propietario), 400);
        assertThat(rechazo.get("codigo").asString()).isEqualTo("CODIGO_INVALIDO");
        assertThat(codigos.findById(codigo.getIdCodigo()).orElseThrow().getIntentosVerificacion()).isEqualTo(1);
        assertThat(sql.queryForObject("SELECT count(*) FROM refresh_token WHERE usuario_id=?", Long.class, propietario.getIdUsuario())).isZero();
    }

    private CodigoVerificacion nuevoCodigo() {
        return codigos.saveAndFlush(CodigoVerificacion.builder().usuario(propietario).codigo("123456")
                .creadoEn(ahora).expiraEn(ahora.plusSeconds(600)).usado(false).build());
    }
    private String firmado(Instant expira, String clave, boolean version) {
        var builder = Jwts.builder().subject(propietario.getEmail()).claim("idUsuario", propietario.getIdUsuario().toString())
                .claim("pre_auth", true).issuedAt(Date.from(ahora.minusSeconds(120))).expiration(Date.from(expira));
        if (version) builder.claim("versionSesion", 0L);
        return builder.signWith(Keys.hmacShaKeyFor(clave.getBytes(StandardCharsets.UTF_8)), Jwts.SIG.HS256).compact();
    }
    private JsonNode llamar(String ruta, Map<String, Object> cuerpo, String cabecera, int esperado) throws Exception {
        var peticion = post(ruta).servletPath(ruta).contentType("application/json").content(json.writeValueAsString(cuerpo));
        if (cabecera != null) peticion.header("Authorization", cabecera);
        var respuesta = http.perform(peticion).andReturn().getResponse();
        assertThat(respuesta.getStatus()).as("%s: %s", ruta, respuesta.getStatus() < 400 ? "respuesta correcta" : respuesta.getContentAsString()).isEqualTo(esperado);
        return json.readTree(respuesta.getContentAsString());
    }
    private MvcResult registrar(Map<String, Object> cuerpo) throws Exception {
        return http.perform(post("/auth/register").servletPath("/auth/register").contentType("application/json")
                .content(json.writeValueAsString(cuerpo))).andReturn();
    }
    private Map<String, Object> estadoDatos() {
        return sql.queryForMap("SELECT (SELECT count(*) FROM usuario) AS usuarios, (SELECT count(*) FROM codigo_verificacion) AS codigos, "
                + "(SELECT count(*) FROM refresh_token) AS sesiones, (SELECT count(*) FROM badge) AS badges, (SELECT count(*) FROM foto) AS fotos, "
                + "(SELECT count(*) FROM log_auditoria) AS logs, (SELECT count(*) FROM evento_auditoria_pendiente) AS pendientes");
    }
    private boolean esRegistro(String campo) { return campo.equals("nombre") || campo.equals("email"); }
    private String ruta(String campo) {
        return esRegistro(campo) ? "/auth/register" : campo.equals("formato") ? "/albumes/" + album.getIdAlbum() + "/fotos"
                : "/mascotas/" + mascota.getIdMascota() + "/badges";
    }
    private Map<String, Object> datos(String campo, String valor) {
        var datos = esRegistro(campo) ? new HashMap<>(registro("Prueba", "registro-" + UUID.randomUUID() + "@example.test", "ClaveQa2026")) : new HashMap<String, Object>();
        if (campo.equals("formato")) datos.put("urlArchivo", "https://example.test/foto.jpg");
        else if (!esRegistro(campo)) { datos.put("mascotaId", mascota.getIdMascota()); datos.put("texto", "Sociable"); datos.put("emoji", "★"); }
        datos.put(campo, valor);
        return datos;
    }
    private Map<String, Object> registro(String nombre, String email, String clave) {
        return Map.of("nombre", nombre, "email", email, "password", clave);
    }
    private String valor(String campo, int longitud) {
        if (!campo.equals("email")) return "x".repeat(longitud);
        return UUID.randomUUID().toString().replace("-", "") + "a".repeat(32) + "@" + "b".repeat(63) + "." + "c".repeat(longitud - 129);
    }
}
