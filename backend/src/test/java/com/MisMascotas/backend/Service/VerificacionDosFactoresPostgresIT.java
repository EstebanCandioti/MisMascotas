package com.MisMascotas.backend.Service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.beans.factory.annotation.Autowired;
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
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import com.MisMascotas.backend.Entity.CodigoVerificacion;
import com.MisMascotas.backend.Entity.RefreshToken;
import com.MisMascotas.backend.Entity.Usuario;
import com.MisMascotas.backend.Repository.CodigoVerificacionRepository;
import com.MisMascotas.backend.Repository.RefreshTokenRepository;
import com.MisMascotas.backend.Repository.UsuarioRepository;
import com.MisMascotas.backend.Security.JwtService;
import tools.jackson.databind.json.JsonMapper;

/** HTTP y transacciones reales sobre PostgreSQL descartable; nunca usa el entorno QA habitual. */
@SpringBootTest(properties = "spring.datasource.hikari.maximum-pool-size=25")
@AutoConfigureMockMvc
@ActiveProfiles("ci")
@Testcontainers
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@ExtendWith(OutputCaptureExtension.class)
class VerificacionDosFactoresPostgresIT {
    @Container
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17.6")
            .withDatabaseName("verificacion_2fa").withUsername("qa_ci").withPassword("clave-ficticia-exclusiva-ci");

    @DynamicPropertySource
    static void configurarBase(DynamicPropertyRegistry propiedades) {
        propiedades.add("spring.datasource.url", postgres::getJdbcUrl);
        propiedades.add("spring.datasource.username", postgres::getUsername);
        propiedades.add("spring.datasource.password", postgres::getPassword);
    }

    @org.springframework.beans.factory.annotation.Value("${jwt.secret}") String secretoJwt;
    @Autowired MockMvc mvc;
    @Autowired UsuarioRepository usuarios;
    @Autowired JdbcTemplate sql;
    @Autowired DataSource fuenteDatos;
    @Autowired JwtService jwt;
    @Autowired JsonMapper json;
    @Autowired CodigoVerificacionService generadorCodigos;
    @Autowired PlatformTransactionManager transacciones;
    @Autowired IntentosDosFactoresService reservas;
    @MockitoSpyBean VerificacionDosFactoresService verificador;
    @Autowired org.springframework.security.crypto.password.PasswordEncoder codificador;
    @MockitoSpyBean CodigoVerificacionRepository codigos;
    @MockitoSpyBean RefreshTokenRepository refresh;
    @MockitoBean EmailService correo;
    @MockitoBean Clock reloj;
    // PostgreSQL conserva microsegundos: usar la misma precisión evita redondeos en el límite de vencimiento.
    final Instant ahora = Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS);
    Usuario usuario;
    CodigoVerificacion codigo;
    String tokenPreAuth;

    @BeforeEach void preparar() {
        when(reloj.instant()).thenReturn(ahora);
        usuario = new Usuario();
        usuario.setNombre("Prueba de transacciones 2FA");
        usuario.setEmail("2fa-" + UUID.randomUUID() + "@example.test");
        usuario.setPasswordHash(codificador.encode("Clave-ficticia-2FA!"));
        usuario.setActivo(true); usuario.setEsPremium(false);
        usuario = usuarios.saveAndFlush(usuario);
        codigo = codigos.saveAndFlush(CodigoVerificacion.builder().usuario(usuario).codigo("123456")
                .creadoEn(ahora).expiraEn(ahora.plusSeconds(600)).usado(false).build());
        tokenPreAuth = jwt.generarTokenPreAuth(usuario);
    }

    @Test void veinteHilosConsumenElMismoCodigoYExactamenteUnoObtieneSesion() throws Exception {
        int cantidad = 20;
        var preparados = new CountDownLatch(cantidad);
        var salida = new CountDownLatch(1);
        var resultados = new ArrayList<MvcResult>();
        try (var hilos = Executors.newFixedThreadPool(cantidad)) {
            var pendientes = new ArrayList<java.util.concurrent.Future<MvcResult>>();
            for (int i = 0; i < cantidad; i++) pendientes.add(hilos.submit(() -> {
                preparados.countDown();
                if (!salida.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("No se liberó la carrera");
                return verificar("123456");
            }));
            assertThat(preparados.await(10, TimeUnit.SECONDS)).isTrue();
            salida.countDown();
            for (var pendiente : pendientes) resultados.add(pendiente.get(40, TimeUnit.SECONDS));
        }

        assertThat(resultados.stream().filter(r -> r.getResponse().getStatus() == 200).count()).isEqualTo(1);
        assertThat(resultados.stream().filter(r -> r.getResponse().getStatus() == 400).count()).isEqualTo(19);
        for (var resultado : resultados) {
            var cuerpo = json.readTree(resultado.getResponse().getContentAsString());
            if (resultado.getResponse().getStatus() == 200) {
                assertThat(jwt.extraerIdUsuario(cuerpo.path("accessToken").asText())).isEqualTo(usuario.getIdUsuario());
                assertThat(cuerpo.path("refreshToken").asText()).isNotBlank();
            } else {
                assertThat(cuerpo.path("codigo").asText()).isEqualTo("CODIGO_INVALIDO");
                assertThat(cuerpo.path("intentosRestantes").isIntegralNumber()).isTrue();
                assertThat(cuerpo.path("intentosRestantes").asInt()).isBetween(0, 4);
            }
        }
        assertThat(usado()).isTrue();
        assertThat(cantidadSesiones()).isEqualTo(1);
        assertThat(cantidadAuditorias()).isEqualTo(1);
        assertThat(intentosFallidos()).isBetween(1, 5);
        assertThat(verificadoEn()).isEqualTo(ahora);
    }

    @Test void falloAlGuardarRefreshRevierteElConsumoYPermiteReintentar() throws Exception {
        doThrow(new IllegalStateException("Fallo forzado de persistencia del refresh"))
                .when(refresh).save(any(RefreshToken.class));
        assertThat(verificar("123456").getResponse().getStatus()).isEqualTo(500);
        assertThat(usado()).isFalse();
        assertThat(cantidadSesiones()).isZero();
        assertThat(cantidadAuditorias()).isZero();
        assertThat(intentosFallidos()).isEqualTo(1);
        assertThat(verificadoEn()).isNull();

        reset(refresh);
        assertThat(verificar("123456").getResponse().getStatus()).isEqualTo(200);
        assertThat(usado()).isTrue();
        assertThat(cantidadSesiones()).isEqualTo(1);
        assertThat(cantidadAuditorias()).isEqualTo(1);
        assertThat(intentosFallidos()).isEqualTo(2);
    }

    @Test void codigosIncorrectosSumanIntentosAunqueCadaVerificacionHagaRollback() throws Exception {
        var rollbacks = new AtomicInteger();
        doAnswer(invocacion -> {
            // El intento ya es visible desde otra conexión antes de intentar consumir el código.
            try (var conexion = fuenteDatos.getConnection(); var consulta = conexion.prepareStatement(
                    "SELECT intentos_verificacion FROM codigo_verificacion WHERE id_codigo=?")) {
                consulta.setObject(1, codigo.getIdCodigo());
                try (var filas = consulta.executeQuery()) {
                    filas.next(); assertThat(filas.getInt(1)).isEqualTo(rollbacks.get() + 1);
                }
            }
            if (TransactionSynchronizationManager.isSynchronizationActive()) {
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override public void afterCompletion(int estado) {
                        if (estado == STATUS_ROLLED_BACK) rollbacks.incrementAndGet();
                    }
                });
            }
            return mockingDetails(codigos).getMockCreationSettings().getDefaultAnswer().answer(invocacion);
        }).when(codigos).consumirSiDisponible(eq(codigo.getIdCodigo()), eq(usuario.getIdUsuario()), anyString(), any());

        for (int intento = 1; intento <= 5; intento++) {
            var respuesta = verificar("654321").getResponse();
            assertThat(respuesta.getStatus()).isEqualTo(400);
            var error = json.readTree(respuesta.getContentAsString());
            assertThat(error.path("codigo").asText()).isEqualTo("CODIGO_INVALIDO");
            assertThat(error.path("intentosRestantes").isIntegralNumber()).isTrue();
            assertThat(error.path("intentosRestantes").asInt()).isEqualTo(5 - intento);
            assertThat(intentosFallidos()).isEqualTo(intento);
            assertThat(rollbacks.get()).isEqualTo(intento);
            assertThat(usado()).isFalse();
            assertThat(cantidadSesiones()).isZero();
            assertThat(cantidadAuditorias()).isZero();
        }
        assertThat(verificar("123456").getResponse().getStatus()).isEqualTo(400);
        assertThat(intentosFallidos()).isEqualTo(5);
        assertThat(rollbacks.get()).isEqualTo(5);
    }

    @Test void vencidoConfirmaElReemplazoAntesDeEnviarCorreoYConservaElErrorHttp() throws Exception {
        when(reloj.instant()).thenReturn(ahora.plusSeconds(60));
        sql.update("UPDATE codigo_verificacion SET expira_en=? WHERE id_codigo=?", java.sql.Timestamp.from(ahora), codigo.getIdCodigo());
        var avisos = new CountDownLatch(1);
        var confirmados = new AtomicInteger();
        doAnswer(invocacion -> {
            // Una conexión diferente solo puede observar el código si el commit ya ocurrió.
            try (var conexion = fuenteDatos.getConnection(); var consulta = conexion.prepareStatement("""
                    SELECT count(*) FROM codigo_verificacion c JOIN usuario u ON u.id_usuario=c.usuario_id
                    WHERE u.email=? AND c.codigo=? AND c.usado=false
                    """)) {
                consulta.setString(1, invocacion.getArgument(0)); consulta.setString(2, invocacion.getArgument(1));
                try (var filas = consulta.executeQuery()) { filas.next(); confirmados.set(filas.getInt(1)); }
            } finally { avisos.countDown(); }
            return null;
        }).when(correo).enviarCodigoVerificacion(eq(usuario.getEmail()), anyString());

        var respuesta = verificar("123456").getResponse();
        assertThat(respuesta.getStatus()).isEqualTo(410);
        assertThat(json.readTree(respuesta.getContentAsString()).path("codigo").asText()).isEqualTo("CODIGO_EXPIRADO");
        assertThat(avisos.await(5, TimeUnit.SECONDS)).isTrue();
        assertThat(confirmados.get()).isEqualTo(1);
        assertThat(usado()).isTrue();
        assertThat(sql.queryForObject("SELECT count(*) FROM codigo_verificacion WHERE usuario_id=? AND usado=false",
                Integer.class, usuario.getIdUsuario())).isEqualTo(1);
        assertThat(cantidadSesiones()).isZero();
        assertThat(cantidadAuditorias()).isZero();
    }

    @Test void unaCuentaInactivaNoConsumeElCodigoNiRecibeSesion() throws Exception {
        usuario.setActivo(false); usuarios.saveAndFlush(usuario);
        assertThat(verificar("123456").getResponse().getStatus()).isEqualTo(401);
        assertThat(usado()).isFalse();
        assertThat(cantidadSesiones()).isZero();
        assertThat(cantidadAuditorias()).isZero();
        assertThat(intentosFallidos()).isZero();
        verifyNoInteractions(correo);
    }

    @Test void rollbackDeGeneracionNoEnviaCorreoNiInvalidaElCodigoAnterior() {
        when(reloj.instant()).thenReturn(ahora.plusSeconds(60));
        new TransactionTemplate(transacciones).executeWithoutResult(estado -> {
            generadorCodigos.generarParaUsuario(usuario);
            estado.setRollbackOnly();
        });
        assertThat(usado()).isFalse();
        assertThat(sql.queryForObject("SELECT count(*) FROM codigo_verificacion WHERE usuario_id=?",
                Integer.class, usuario.getIdUsuario())).isEqualTo(1);
        verifyNoInteractions(correo);
    }

    @Test void elQuintoIntentoCorrectoObtieneSesion() throws Exception {
        for (int i = 0; i < 4; i++) assertThat(verificar("654321").getResponse().getStatus()).isEqualTo(400);
        assertThat(verificar("123456").getResponse().getStatus()).isEqualTo(200);
        assertThat(intentosFallidos()).isEqualTo(5);
        assertThat(cantidadSesiones()).isEqualTo(1);
        assertThat(verificadoEn()).isEqualTo(ahora);
    }

    @Test void fallaDeSesionEnQuintaReservaDejaCodigoAgotadoSinUsar() throws Exception {
        for (int i = 0; i < 4; i++) assertThat(verificar("654321").getResponse().getStatus()).isEqualTo(400);
        doThrow(new IllegalStateException("Fallo forzado")).when(refresh).save(any(RefreshToken.class));
        assertThat(verificar("123456").getResponse().getStatus()).isEqualTo(500);
        reset(refresh);
        assertThat(verificar("123456").getResponse().getStatus()).isEqualTo(400);
        assertThat(usado()).isFalse();
        assertThat(verificadoEn()).isNull();
        assertThat(intentosFallidos()).isEqualTo(5);
        assertThat(cantidadSesiones()).isZero();
        assertThat(cantidadAuditorias()).isZero();
    }

    @Test void veinteValoresIncorrectosSoloReservanCincoIntentos() throws Exception {
        var resultados = carrera(() -> verificar("654321"));
        assertThat(resultados).allSatisfy(r -> assertThat(r.getResponse().getStatus()).isEqualTo(400));
        assertThat(intentosFallidos()).isEqualTo(5);
        assertThat(cantidadSesiones()).isZero();
        assertThat(cantidadAuditorias()).isZero();
        assertThat(usado()).isFalse();
        assertThat(verificadoEn()).isNull();
    }

    @Test void todosLosNivelesDeEsperaTienenLimiteInclusivoYRetryAfterRedondeado() throws Exception {
        Instant ultimaEmision = ahora;
        for (long espera : new long[] {60, 300, 900, 3600, 3600}) {
            Instant permitido = ultimaEmision.plusSeconds(espera);
            when(reloj.instant()).thenReturn(permitido.minusNanos(1));
            var antes = estadoCodigos();
            var rechazo = login().getResponse();
            assertThat(rechazo.getStatus()).isEqualTo(429);
            assertThat(rechazo.getHeader("Retry-After")).isEqualTo("1");
            assertThat(rechazo.getHeader("Access-Control-Expose-Headers")).contains("Retry-After");
            assertThat(json.readTree(rechazo.getContentAsString()).path("codigo").asText())
                    .isEqualTo("ESPERA_CODIGO_VERIFICACION");
            assertThat(estadoCodigos()).isEqualTo(antes);
            when(reloj.instant()).thenReturn(permitido);
            assertThat(login().getResponse().getStatus()).isEqualTo(200);
            ultimaEmision = permitido;
            assertThat(cantidadVigentes()).isEqualTo(1);
        }
        verify(correo, times(5)).enviarCodigoVerificacion(eq(usuario.getEmail()), anyString());
        assertThat(cantidadSesiones()).isZero();
        assertThat(intentosFallidos()).isZero();
    }

    @Test void primerCodigoDeLaCuentaSaleSinEspera() throws Exception {
        sql.update("DELETE FROM codigo_verificacion WHERE usuario_id=?", usuario.getIdUsuario());
        assertThat(login().getResponse().getStatus()).isEqualTo(200);
        assertThat(cantidadVigentes()).isEqualTo(1);
        var nuevo = vigente();
        assertThat(nuevo.getCreadoEn()).isEqualTo(ahora);
        assertThat(nuevo.getIntentosVerificacion()).isZero();
        assertThat(nuevo.getVerificadoEn()).isNull();
    }

    @Test void esperaNoImpideVerificarElCodigoVigente() throws Exception {
        var antes = estadoCodigos();
        assertThat(login().getResponse().getStatus()).isEqualTo(429);
        assertThat(estadoCodigos()).isEqualTo(antes);
        verifyNoInteractions(correo);
        assertThat(verificar("123456").getResponse().getStatus()).isEqualTo(200);
        assertThat(cantidadSesiones()).isEqualTo(1);
    }

    @Test void agotamientoNoBloqueaLaCuentaYNuevoCodigoArrancaEnCero() throws Exception {
        for (int i = 0; i < 5; i++) assertThat(verificar("654321").getResponse().getStatus()).isEqualTo(400);
        assertThat(login().getResponse().getStatus()).isEqualTo(429);
        when(reloj.instant()).thenReturn(ahora.plusSeconds(60));
        assertThat(login().getResponse().getStatus()).isEqualTo(200);
        var nuevo = vigente();
        assertThat(nuevo.getIdCodigo()).isNotEqualTo(codigo.getIdCodigo());
        assertThat(nuevo.getIntentosVerificacion()).isZero();
        assertThat(usado()).isTrue();
        assertThat(usuarios.findById(usuario.getIdUsuario()).orElseThrow().isActivo()).isTrue();
        assertThat(verificar(nuevo.getCodigo()).getResponse().getStatus()).isEqualTo(200);
    }

    @Test void exitoReiniciaLaRachaInclusoConEmisionesEnElMismoInstante() throws Exception {
        assertThat(verificar("123456").getResponse().getStatus()).isEqualTo(200);
        // La identidad de emisión desempata las fechas idénticas del reloj controlado.
        assertThat(login().getResponse().getStatus()).isEqualTo(200);
        var nuevo = vigente();
        assertThat(nuevo.getCreadoEn()).isEqualTo(ahora);
        assertThat(nuevo.getIdCodigo()).isNotEqualTo(codigo.getIdCodigo());
        assertThat(login().getResponse().getHeader("Retry-After")).isEqualTo("60");
        assertThat(verificar(nuevo.getCodigo()).getResponse().getStatus()).isEqualTo(200);
        assertThat(login().getResponse().getStatus()).isEqualTo(200);
    }

    @Test void rollbackDeSesionNoReiniciaLaEspera() throws Exception {
        doThrow(new IllegalStateException("Fallo forzado")).when(refresh).save(any(RefreshToken.class));
        assertThat(verificar("123456").getResponse().getStatus()).isEqualTo(500);
        assertThat(verificadoEn()).isNull();
        assertThat(login().getResponse().getHeader("Retry-After")).isEqualTo("60");
    }

    @Test void veinticuatroHorasSinEmitirReinicianSinDependerDelRefresh() throws Exception {
        when(reloj.instant()).thenReturn(ahora.plusSeconds(24 * 3600));
        assertThat(login().getResponse().getStatus()).isEqualTo(200);
        assertThat(login().getResponse().getHeader("Retry-After")).isEqualTo("60");
    }

    @Test void unaPausaDeVeinticuatroHorasEntreEmisionesCortaLaRachaHistorica() throws Exception {
        when(reloj.instant()).thenReturn(ahora.plusSeconds(24 * 3600));
        assertThat(login().getResponse().getStatus()).isEqualTo(200);
        when(reloj.instant()).thenReturn(ahora.plusSeconds(24 * 3600 + 60));
        assertThat(login().getResponse().getStatus()).isEqualTo(200);
        // Cuenta dos emisiones de la nueva racha; la anterior a la pausa no suma una tercera.
        assertThat(login().getResponse().getHeader("Retry-After")).isEqualTo("300");
    }

    @Test void emisionesCadaVeintitresHorasNoReinicianLaRacha() throws Exception {
        for (int i = 1; i <= 5; i++) {
            when(reloj.instant()).thenReturn(ahora.plusSeconds(i * 23L * 3600));
            assertThat(login().getResponse().getStatus()).isEqualTo(200);
            long espera = new long[] {300, 900, 3600, 3600, 3600}[i - 1];
            assertThat(login().getResponse().getHeader("Retry-After")).isEqualTo(Long.toString(espera));
        }
    }

    @Test void refreshNoReiniciaNiIncrementaLaRacha() throws Exception {
        var sesion = json.readTree(verificar("123456").getResponse().getContentAsString());
        assertThat(login().getResponse().getStatus()).isEqualTo(200);
        var antes = estadoCodigos();
        var renovacion = mvc.perform(post("/auth/refresh").servletPath("/auth/refresh")
                .contentType("application/json").content(json.writeValueAsString(java.util.Map.of(
                        "refreshToken", sesion.path("refreshToken").asText())))).andReturn();
        assertThat(renovacion.getResponse().getStatus()).isEqualTo(200);
        assertThat(estadoCodigos()).isEqualTo(antes);
        assertThat(login().getResponse().getHeader("Retry-After")).isEqualTo("60");
        when(reloj.instant()).thenReturn(ahora.plusSeconds(21L * 24 * 3600));
        assertThat(login().getResponse().getStatus()).isEqualTo(200);
        assertThat(login().getResponse().getHeader("Retry-After")).isEqualTo("60");
    }

    @Test void emisionesConcurrentesAceptanSoloUnaYConservanUnCodigoDisponible() throws Exception {
        when(reloj.instant()).thenReturn(ahora.plusSeconds(60));
        var resultados = carrera(this::login);
        assertThat(resultados.stream().filter(r -> r.getResponse().getStatus() == 200).count()).isEqualTo(1);
        assertThat(resultados.stream().filter(r -> r.getResponse().getStatus() == 429).count()).isEqualTo(19);
        assertThat(cantidadVigentes()).isEqualTo(1);
        assertThat(sql.queryForObject("SELECT count(*) FROM codigo_verificacion WHERE usuario_id=?",
                Integer.class, usuario.getIdUsuario())).isEqualTo(2);
        verify(correo, times(1)).enviarCodigoVerificacion(eq(usuario.getEmail()), anyString());
    }

    @Test void unaReservaNoPuedeConsumirElReemplazoAunqueCoincidaElValor() {
        UUID reservado = reservas.reservar(usuario.getIdUsuario(), usuario.getVersionSesion());
        when(reloj.instant()).thenReturn(ahora.plusSeconds(60));
        var reemplazo = generadorCodigos.generarParaUsuario(usuario);
        sql.update("UPDATE codigo_verificacion SET codigo='123456' WHERE id_codigo=?", reemplazo.getIdCodigo());
        assertThatThrownBy(() -> verificador.verificarYCrearSesion(usuario.getIdUsuario(), usuario.getVersionSesion(), reservado, "123456"))
                .isInstanceOf(com.MisMascotas.backend.Exception.CodigoInvalidoException.class)
                .satisfies(error -> assertThat(((com.MisMascotas.backend.Exception.CodigoInvalidoException) error)
                        .getIntentosRestantes()).isZero());
        assertThat(cantidadSesiones()).isZero();
        assertThat(vigente().getIdCodigo()).isEqualTo(reemplazo.getIdCodigo());
        assertThat(vigente().getIntentosVerificacion()).isZero();
        assertThat(vigente().getVerificadoEn()).isNull();
    }

    @Test void emisionYVerificacionConcurrentesTerminanSinDosCodigosNiSesionesDuplicadas() throws Exception {
        when(reloj.instant()).thenReturn(ahora.plusSeconds(60));
        var salir = new CountDownLatch(1);
        try (var hilos = Executors.newFixedThreadPool(2)) {
            var emision = hilos.submit(() -> { salir.await(); return login(); });
            var verificacion = hilos.submit(() -> { salir.await(); return verificar("123456"); });
            salir.countDown();
            assertThat(emision.get(20, TimeUnit.SECONDS).getResponse().getStatus()).isEqualTo(200);
            assertThat(verificacion.get(20, TimeUnit.SECONDS).getResponse().getStatus()).isIn(200, 400);
        }
        assertThat(cantidadVigentes()).isEqualTo(1);
        assertThat(cantidadSesiones()).isBetween(0, 1);
        assertThat(vigente().getVerificadoEn()).isNull();
    }

    @Test void vencidoNoEvadeLaEsperaConReenvioAutomatico() throws Exception {
        sql.update("UPDATE codigo_verificacion SET expira_en=? WHERE id_codigo=?",
                java.sql.Timestamp.from(ahora), codigo.getIdCodigo());
        var antes = estadoCodigos();
        var respuesta = verificar("123456").getResponse();
        assertThat(respuesta.getStatus()).isEqualTo(429);
        assertThat(respuesta.getHeader("Retry-After")).isEqualTo("60");
        assertThat(respuesta.getContentAsString()).doesNotContain("Te enviamos");
        assertThat(estadoCodigos()).isEqualTo(antes);
        verifyNoInteractions(correo);
    }

    @Test void alertasIncluyenCuentaIpYFechaSinSecretosNiBloqueo(CapturedOutput salida) throws Exception {
        for (int i = 0; i < 6; i++) verificar("654321");
        login();
        String alertas = salida.getAll().lines().filter(l -> l.contains("Alerta 2FA:")).collect(java.util.stream.Collectors.joining("\n"));
        assertThat(alertas).contains(usuario.getIdUsuario().toString(), "ip=127.0.0.1", "fecha=", "CODIGO_AGOTADO", "EMISION_EN_ESPERA")
                .doesNotContain("123456", "654321", "Clave-ficticia-2FA!", tokenPreAuth, usuario.getEmail());
        assertThat(usuarios.findById(usuario.getIdUsuario()).orElseThrow().isActivo()).isTrue();
    }

    @ParameterizedTest
    @CsvSource({"1,300", "0,60"})
    void reinicioOcurreExactamenteALasVeinticuatroHoras(long nanosAntes, long esperaPosterior) throws Exception {
        when(reloj.instant()).thenReturn(ahora.plusSeconds(24 * 3600).minusNanos(nanosAntes));
        assertThat(login().getResponse().getStatus()).isEqualTo(200);
        assertThat(login().getResponse().getHeader("Retry-After")).isEqualTo(Long.toString(esperaPosterior));
    }

    @Test void registroEmiteUnCodigoYNoPermiteSaltarLaEsperaConLogin() throws Exception {
        String email = "registro-" + UUID.randomUUID() + "@example.test";
        var registro = mvc.perform(post("/auth/register").servletPath("/auth/register").contentType("application/json")
                .content(json.writeValueAsString(java.util.Map.of("nombre", "Cuenta de prueba", "email", email,
                        "password", "Clave-ficticia-2FA!")))).andReturn().getResponse();
        assertThat(registro.getStatus()).isEqualTo(200);
        assertThat(json.readTree(registro.getContentAsString()).path("token").asText()).isNotBlank();
        var repetir = mvc.perform(post("/auth/login").servletPath("/auth/login").contentType("application/json")
                .content(json.writeValueAsString(java.util.Map.of("email", email,
                        "password", "Clave-ficticia-2FA!")))).andReturn().getResponse();
        assertThat(repetir.getStatus()).isEqualTo(429);
        assertThat(repetir.getHeader("Retry-After")).isEqualTo("60");
        verify(correo, times(1)).enviarCodigoVerificacion(eq(email), anyString());
    }

    @Test void falloDeCorreoPosteriorAlCommitConservaCodigoYEspera() {
        when(reloj.instant()).thenReturn(ahora.plusSeconds(60));
        doThrow(new IllegalStateException("Falla simulada al despachar correo"))
                .when(correo).enviarCodigoVerificacion(eq(usuario.getEmail()), anyString());
        // El listener posterior al commit registra su falla; la emisión confirmada no se revierte.
        assertThatCode(() -> generadorCodigos.generarParaUsuario(usuario)).doesNotThrowAnyException();
        assertThat(cantidadVigentes()).isEqualTo(1);
        assertThat(usado()).isTrue();
        assertThat(vigente().getIdCodigo()).isNotEqualTo(codigo.getIdCodigo());
        assertThatThrownBy(() -> generadorCodigos.generarParaUsuario(usuario))
                .isInstanceOf(com.MisMascotas.backend.Exception.EsperaCodigoVerificacionException.class);
        verify(correo, times(1)).enviarCodigoVerificacion(eq(usuario.getEmail()), anyString());
    }

    @Test void versionActualNoCeroPermiteVerificarYRenovarSinCambiarElContrato() throws Exception {
        usuario.setVersionSesion(2147483648L);
        usuario = usuarios.saveAndFlush(usuario);
        tokenPreAuth = jwt.generarTokenPreAuth(usuario);
        assertThat(jwt.extraerVersionSesion(tokenPreAuth)).isEqualTo(2147483648L);
        var respuesta = verificar("123456").getResponse();
        assertThat(respuesta.getStatus()).isEqualTo(200);
        var sesion = json.readTree(respuesta.getContentAsString());
        assertThat(sesion.properties()).extracting(java.util.Map.Entry::getKey)
                .containsExactlyInAnyOrder("accessToken", "refreshToken", "tipo", "accessTokenExpiraEn");
        assertThat(jwt.extraerVersionSesion(sesion.path("accessToken").asText())).isEqualTo(2147483648L);
        var renovada = mvc.perform(post("/auth/refresh").servletPath("/auth/refresh")
                .contentType("application/json").content(json.writeValueAsString(java.util.Map.of(
                        "refreshToken", sesion.path("refreshToken").asText())))).andReturn().getResponse();
        assertThat(renovada.getStatus()).isEqualTo(200);
        assertThat(jwt.extraerVersionSesion(json.readTree(renovada.getContentAsString()).path("accessToken").asText()))
                .isEqualTo(2147483648L);
        assertThat(intentosFallidos()).isEqualTo(1);
    }

    @Test void preautenticacionAnteriorNoConsumeElCodigoNuevoDeLaCuentaReactivada() throws Exception {
        // Preparación controlada: todavía no existe una operación pública para desactivar o reactivar.
        sql.update("UPDATE usuario SET activo=false, version_sesion=version_sesion+1 WHERE id_usuario=?", usuario.getIdUsuario());
        sql.update("UPDATE usuario SET activo=true WHERE id_usuario=?", usuario.getIdUsuario());
        usuario = usuarios.findById(usuario.getIdUsuario()).orElseThrow();
        when(reloj.instant()).thenReturn(ahora.plusSeconds(60));
        codigo = generadorCodigos.generarParaUsuario(usuario);
        var antes = estadoCodigos();
        var respuesta = verificar(codigo.getCodigo()).getResponse();
        assertThat(respuesta.getStatus()).isEqualTo(401);
        assertThat(json.readTree(respuesta.getContentAsString()).path("codigo").asText()).isEqualTo("NO_AUTENTICADO");
        assertThat(estadoCodigos()).isEqualTo(antes);
        assertThat(cantidadSesiones()).isZero();
        assertThat(cantidadAuditorias()).isZero();
        verify(correo, times(1)).enviarCodigoVerificacion(eq(usuario.getEmail()), anyString());

        tokenPreAuth = jwt.generarTokenPreAuth(usuario);
        assertThat(verificar(codigo.getCodigo()).getResponse().getStatus()).isEqualTo(200);
        assertThat(cantidadSesiones()).isEqualTo(1);
    }

    @Test void preautenticacionSinVersionRecibe401SinGastarIntentos() throws Exception {
        tokenPreAuth = firmarPreautenticacionSinVersion();
        var antes = estadoCodigos();
        var respuesta = verificar("123456").getResponse();
        assertThat(respuesta.getStatus()).isEqualTo(401);
        var error = json.readTree(respuesta.getContentAsString());
        assertThat(error.path("codigo").asText()).isEqualTo("NO_AUTENTICADO");
        assertThat(error.path("mensaje").asText()).isEqualTo("Credenciales invalidas");
        assertThat(error.path("timestamp").asText()).isNotBlank();
        assertThat(estadoCodigos()).isEqualTo(antes);
        assertThat(cantidadSesiones()).isZero();
        assertThat(cantidadAuditorias()).isZero();
        verifyNoInteractions(correo);
    }

    @Test void versionFuturaTambienSeRechazaSinReservar() throws Exception {
        usuario.setVersionSesion(1L);
        tokenPreAuth = jwt.generarTokenPreAuth(usuario);
        var antes = estadoCodigos();
        assertThat(verificar("123456").getResponse().getStatus()).isEqualTo(401);
        assertThat(estadoCodigos()).isEqualTo(antes);
        assertThat(cantidadSesiones()).isZero();
        verifyNoInteractions(correo);
    }

    @Test void cambioDeVersionEntreReservaYConsumoImpideCrearSesion() {
        UUID reservado = reservas.reservar(usuario.getIdUsuario(), 0L);
        sql.update("UPDATE usuario SET version_sesion=1 WHERE id_usuario=?", usuario.getIdUsuario());
        assertThatThrownBy(() -> verificador.verificarYCrearSesion(usuario.getIdUsuario(), 0L, reservado, "123456"))
                .isInstanceOf(org.springframework.security.authentication.BadCredentialsException.class);
        assertThat(usado()).isFalse();
        assertThat(intentosFallidos()).isEqualTo(1);
        assertThat(verificadoEn()).isNull();
        assertThat(cantidadSesiones()).isZero();
        assertThat(cantidadAuditorias()).isZero();
    }

    @Test void cambioDeVersionEntreReservaYConsumoSeRechazaTambienEnLaPeticionHttp() throws Exception {
        doAnswer(invocacion -> {
            // Otra conexión confirma el cambio entre las dos fases reales de la petición HTTP.
            try (var conexion = fuenteDatos.getConnection(); var cambio = conexion.prepareStatement(
                    "UPDATE usuario SET version_sesion=1 WHERE id_usuario=?")) {
                cambio.setObject(1, usuario.getIdUsuario());
                assertThat(cambio.executeUpdate()).isEqualTo(1);
            }
            return invocacion.callRealMethod();
        }).when(verificador).verificarYCrearSesion(eq(usuario.getIdUsuario()), eq(0L), any(), eq("123456"));
        assertThat(verificar("123456").getResponse().getStatus()).isEqualTo(401);
        assertThat(usado()).isFalse();
        assertThat(intentosFallidos()).isEqualTo(1);
        assertThat(cantidadSesiones()).isZero();
        assertThat(cantidadAuditorias()).isZero();
    }

    @Test void tokenAnteriorNoProvocaReenvioAunqueElCodigoEsteVencido() throws Exception {
        sql.update("UPDATE usuario SET version_sesion=1 WHERE id_usuario=?", usuario.getIdUsuario());
        sql.update("UPDATE codigo_verificacion SET expira_en=? WHERE id_codigo=?", java.sql.Timestamp.from(ahora), codigo.getIdCodigo());
        when(reloj.instant()).thenReturn(ahora.plusSeconds(60));
        var antes = estadoCodigos();
        assertThat(verificar("123456").getResponse().getStatus()).isEqualTo(401);
        assertThat(estadoCodigos()).isEqualTo(antes);
        assertThat(cantidadSesiones()).isZero();
        verifyNoInteractions(correo);
    }

    @Test void reenvioConUnaCuentaLeidaAntesDelCambioNoEmiteNiInvalidaCodigos() {
        sql.update("UPDATE usuario SET version_sesion=1 WHERE id_usuario=?", usuario.getIdUsuario());
        when(reloj.instant()).thenReturn(ahora.plusSeconds(60));
        var antes = estadoCodigos();
        assertThatThrownBy(() -> generadorCodigos.generarParaUsuario(usuario))
                .isInstanceOf(org.springframework.security.authentication.BadCredentialsException.class);
        assertThat(estadoCodigos()).isEqualTo(antes);
        verifyNoInteractions(correo);
    }

    private String firmarPreautenticacionSinVersion() {
        // Simula un JWT anterior al despliegue de SES-03, conservando una firma y vencimiento válidos.
        return io.jsonwebtoken.Jwts.builder().subject(usuario.getEmail())
                .claim("idUsuario", usuario.getIdUsuario().toString()).claim("pre_auth", true)
                .expiration(java.util.Date.from(Instant.now().plusSeconds(600)))
                .signWith(io.jsonwebtoken.security.Keys.hmacShaKeyFor(secretoJwt.getBytes(java.nio.charset.StandardCharsets.UTF_8)))
                .compact();
    }

    private MvcResult login() throws Exception {
        return mvc.perform(post("/auth/login").servletPath("/auth/login")
                .header("Origin", "http://localhost:5173").contentType("application/json")
                .content(json.writeValueAsString(java.util.Map.of("email", usuario.getEmail(),
                        "password", "Clave-ficticia-2FA!")))).andReturn();
    }

    private java.util.List<java.util.Map<String, Object>> estadoCodigos() {
        return sql.queryForList("SELECT * FROM codigo_verificacion WHERE usuario_id=? ORDER BY orden_emision", usuario.getIdUsuario());
    }

    private int cantidadVigentes() {
        return sql.queryForObject("SELECT count(*) FROM codigo_verificacion WHERE usuario_id=? AND usado=false",
                Integer.class, usuario.getIdUsuario());
    }

    private CodigoVerificacion vigente() {
        return codigos.findFirstByUsuario_IdUsuarioAndUsadoFalseOrderByCreadoEnDesc(usuario.getIdUsuario()).orElseThrow();
    }

    private java.util.List<MvcResult> carrera(java.util.concurrent.Callable<MvcResult> accion) throws Exception {
        var preparados = new CountDownLatch(20);
        var salir = new CountDownLatch(1);
        var resultados = new ArrayList<MvcResult>();
        try (var hilos = Executors.newFixedThreadPool(20)) {
            var pendientes = new ArrayList<java.util.concurrent.Future<MvcResult>>();
            for (int i = 0; i < 20; i++) pendientes.add(hilos.submit(() -> {
                preparados.countDown();
                if (!salir.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("No se liberó la carrera");
                return accion.call();
            }));
            assertThat(preparados.await(10, TimeUnit.SECONDS)).isTrue();
            salir.countDown();
            for (var pendiente : pendientes) resultados.add(pendiente.get(40, TimeUnit.SECONDS));
        }
        return resultados;
    }

    private MvcResult verificar(String valor) throws Exception {
        return mvc.perform(post("/auth/verificar-codigo").servletPath("/auth/verificar-codigo")
                .header("Authorization", "Bearer " + tokenPreAuth)
                .contentType("application/json").content("{\"codigo\":\"" + valor + "\"}")).andReturn();
    }

    private boolean usado() { return sql.queryForObject("SELECT usado FROM codigo_verificacion WHERE id_codigo=?", Boolean.class, codigo.getIdCodigo()); }
    private int intentosFallidos() { return sql.queryForObject("SELECT intentos_verificacion FROM codigo_verificacion WHERE id_codigo=?", Integer.class, codigo.getIdCodigo()); }
    private Instant verificadoEn() {
        var fecha = sql.queryForObject("SELECT verificado_en FROM codigo_verificacion WHERE id_codigo=?", java.sql.Timestamp.class, codigo.getIdCodigo());
        return fecha == null ? null : fecha.toInstant();
    }
    private int cantidadSesiones() { return sql.queryForObject("SELECT count(*) FROM refresh_token WHERE usuario_id=?", Integer.class, usuario.getIdUsuario()); }
    private int cantidadAuditorias() { return sql.queryForObject("SELECT count(*) FROM evento_auditoria_pendiente WHERE actor_id=? AND tipo_accion='LOGIN'", Integer.class, usuario.getIdUsuario()); }
}
