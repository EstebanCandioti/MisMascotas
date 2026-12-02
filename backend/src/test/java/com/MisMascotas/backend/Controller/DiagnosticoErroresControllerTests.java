package com.MisMascotas.backend.Controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.sql.SQLException;
import java.time.Instant;
import java.util.Set;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import tools.jackson.databind.json.JsonMapper;
import com.MisMascotas.backend.Exception.*;
import com.MisMascotas.backend.Service.AuthService;

/** Verifica el contrato HTTP y captura exclusivamente los logs del manejador global. */
class DiagnosticoErroresControllerTests {
    private static final String CUERPO = "{\"email\":\"cuenta@example.test\",\"password\":\"ClavePrivadaApi05\"}";
    private final AuthService auth = mock(AuthService.class);
    private final Logger logger = (Logger) LoggerFactory.getLogger(GlobalExceptionHandler.class);
    private final ListAppender<ILoggingEvent> registros = new ListAppender<>();
    private Level nivelAnterior;
    private boolean propagacionAnterior;
    private MockMvc http;

    @BeforeEach
    void preparar() {
        nivelAnterior = logger.getLevel();
        propagacionAnterior = logger.isAdditive();
        registros.setContext(logger.getLoggerContext());
        registros.start();
        logger.addAppender(registros);
        logger.setLevel(Level.ERROR);
        logger.setAdditive(false);
        http = MockMvcBuilders.standaloneSetup(new AuthController(auth))
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    @AfterEach
    void restaurarLogging() {
        logger.detachAppender(registros);
        registros.stop();
        logger.setLevel(nivelAnterior);
        logger.setAdditive(propagacionAnterior);
    }

    @Test
    void falloConCausaSqlDejaDiagnosticoSinDatosPrivadosYConservaEl500() throws Exception {
        var causa = new SQLException("SELECT token FROM usuario WHERE email='cuenta@example.test'; codigo=123456", "23505");
        causa.setStackTrace(new StackTraceElement[] {
                new StackTraceElement("com.MisMascotas.backend.Repository.UsuarioRepository", "guardar", "UsuarioRepository.java", 61)});
        var fallo = new IllegalStateException("password=ClavePrivadaApi05; Bearer acceso-privado-api05; refresh=refresh-privado-api05", causa);
        fallo.setStackTrace(new StackTraceElement[] {
                new StackTraceElement("com.MisMascotas.backend.Service.AuthService", "autenticarCredenciales", "AuthService.java", 98)});
        fallo.addSuppressed(new RuntimeException("Authorization: Bearer suprimido-privado-api05"));
        verificar500(fallo);

        String diagnostico = unicoError();
        assertThat(diagnostico).contains("java.lang.IllegalStateException", "java.sql.SQLException", "SQLState=23505",
                "AuthService.java:98", "UsuarioRepository.java:61", "java.lang.RuntimeException");
        assertThat(diagnostico).doesNotContain("ClavePrivadaApi05", "acceso-privado-api05", "refresh-privado-api05",
                "suprimido-privado-api05", "cuenta@example.test", "123456", "SELECT token", "cabecera-privada-api05", "query-privada-api05");
    }

    @Test
    void excepcionSinMensajeTambienSePuedeDiagnosticar() throws Exception {
        verificar500(new NullPointerException());
        assertThat(unicoError()).contains("java.lang.NullPointerException", "DiagnosticoErroresControllerTests.java:");
    }

    @Test
    void sqlStateConTextoNoConfiableNoSeRegistra() throws Exception {
        verificar500(new RuntimeException("dato privado", new SQLException("dato privado", "token-privado-api05")));
        assertThat(unicoError()).contains("java.sql.SQLException").doesNotContain("token-privado-api05", "dato privado");
    }

    @Test
    void cadenaCiclicaNoHaceRecorrerIndefinidamenteElDiagnostico() {
        var primero = new RuntimeException("privado primero");
        var segundo = new IllegalStateException("privado segundo");
        primero.initCause(segundo);
        segundo.initCause(primero);
        // Spring recorre las causas antes de seleccionar el handler; aquí se prueba solo nuestro diagnóstico.
        var respuesta = new GlobalExceptionHandler().handleGenericException(primero);
        assertThat(respuesta.getStatusCode().value()).isEqualTo(500);
        assertThat(respuesta.getBody().codigo()).isEqualTo("ERROR_INTERNO");
        assertThat(unicoError()).contains("java.lang.RuntimeException", "java.lang.IllegalStateException")
                .doesNotContain("privado primero", "privado segundo");
    }

    @Test
    void cadenaMuyLargaProduceUnDiagnosticoAcotado() throws Exception {
        RuntimeException causa = new RuntimeException("privado final");
        for (int i = 0; i < 100; i++) causa = new RuntimeException("privado " + i, causa);
        verificar500(causa);
        assertThat(unicoError()).contains("omitid").doesNotContain("privado");
    }

    @ParameterizedTest
    @MethodSource("rechazosEsperados")
    void erroresEsperadosConservanSuRespuestaSinRegistrarUnFalloInterno(RuntimeException error, int estado,
            String codigo) throws Exception {
        // thenAnswer conserva la traza del fallo preparado; thenThrow la reemplaza al invocar el mock.
        when(auth.autenticarCredenciales(any())).thenAnswer(invocacion -> { throw error; });
        http.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON).content(CUERPO))
                .andExpect(status().is(estado)).andExpect(jsonPath("$.codigo").value(codigo));
        assertThat(registros.list).isEmpty();
    }

    static Stream<Arguments> rechazosEsperados() {
        return Stream.of(
                Arguments.of(new ValidacionRequestException("Campo inválido"), 400, "ERROR_VALIDACION"),
                Arguments.of(new ReglaNegocioException("Operación no permitida"), 400, "ERROR_NEGOCIO"),
                Arguments.of(new RecursoNoEncontradoException("Recurso ausente"), 404, "RECURSO_NO_ENCONTRADO"),
                Arguments.of(new BadCredentialsException("Credencial inválida"), 401, "NO_AUTENTICADO"),
                Arguments.of(new AccesoDenegadoException("Sin permiso"), 403, "ACCESO_DENEGADO"),
                Arguments.of(new PremiumRequeridoException(), 403, "PREMIUM_REQUERIDO"));
    }

    @Test
    void jsonInvalidoNoGeneraUnLogDeErrorInterno() throws Exception {
        http.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON).content("{"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.codigo").value("ERROR_VALIDACION"));
        verifyNoInteractions(auth);
        assertThat(registros.list).isEmpty();
    }

    private void verificar500(RuntimeException error) throws Exception {
        // thenAnswer conserva la traza del fallo preparado; thenThrow la reemplaza al invocar el mock.
        when(auth.autenticarCredenciales(any())).thenAnswer(invocacion -> { throw error; });
        var respuesta = http.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON).content(CUERPO)
                .header("Authorization", "Bearer cabecera-privada-api05").queryParam("dato", "query-privada-api05"))
                .andExpect(status().isInternalServerError())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.codigo").value("ERROR_INTERNO"))
                .andExpect(jsonPath("$.mensaje").value("Ocurrio un error inesperado")).andReturn();
        var cuerpo = JsonMapper.builder().build().readTree(respuesta.getResponse().getContentAsString());
        var campos = new java.util.HashSet<String>();
        cuerpo.propertyNames().forEach(campos::add);
        assertThat(campos).isEqualTo(Set.of("codigo", "mensaje", "timestamp"));
        assertThat(Instant.parse(cuerpo.get("timestamp").asString())).isNotNull();
        assertThat(respuesta.getResponse().getContentAsString()).doesNotContain("privado", "Privada", "java.lang", "java.sql", "SQLState", "stackTrace");
        verify(auth).autenticarCredenciales(any());
    }

    private String unicoError() {
        assertThat(registros.list).hasSize(1);
        var registro = registros.list.getFirst();
        assertThat(registro.getLevel()).isEqualTo(Level.ERROR);
        // El Throwable original no puede quedar adjunto: su mensaje podría exponer datos al appender.
        assertThat(registro.getThrowableProxy()).isNull();
        assertThat(registro.getArgumentArray()).noneMatch(Throwable.class::isInstance);
        return registro.getFormattedMessage();
    }
}
