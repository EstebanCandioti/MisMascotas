package com.MisMascotas.backend.Service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import com.MisMascotas.backend.Entity.*;
import com.MisMascotas.backend.Repository.*;
import com.MisMascotas.backend.Recordatorios.CalculadorOcurrencias;
import com.MisMascotas.backend.Security.JwtService;
import com.MisMascotas.backend.Integration.MercadoPagoGateway;

/** REC-10: respuestas HTTP y ausencia de cambios parciales en PostgreSQL real. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("ci")
@Testcontainers
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class EstadoRecordatorioPostgresIT {
    @Container static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17.6")
            .withDatabaseName("estado_recordatorio").withUsername("qa_ci").withPassword("clave-ficticia-exclusiva-ci");
    @DynamicPropertySource static void configurar(DynamicPropertyRegistry p) {
        p.add("spring.datasource.url", postgres::getJdbcUrl);
        p.add("spring.datasource.username", postgres::getUsername);
        p.add("spring.datasource.password", postgres::getPassword);
    }
    @Autowired MockMvc http;
    @Autowired JdbcTemplate sql;
    @Autowired UsuarioRepository usuarios;
    @Autowired MascotaRepository mascotas;
    @Autowired RecordatorioRepository registros;
    @Autowired OcurrenciaRecordatorioRepository ocurrencias;
    @Autowired EstadoRepository estados;
    @Autowired JwtService jwt;
    @Autowired JsonMapper json;
    @MockitoBean Clock reloj;
    @MockitoBean EmailService correo;
    @MockitoBean MercadoPagoGateway proveedor;
    private final Instant ahora = Instant.parse("2030-01-02T15:00:00Z");
    private Usuario propietario, ajeno;
    private Mascota mascota;
    private String token;

    @BeforeEach void preparar() {
        when(reloj.instant()).thenReturn(ahora);
        propietario = usuario(); ajeno = usuario(); token = jwt.generarToken(propietario);
        mascota = new Mascota(); mascota.setNombre("Luna"); mascota.setEspecie("Gato"); mascota.setPropietario(propietario);
        mascota = mascotas.saveAndFlush(mascota);
    }

    @ParameterizedTest @CsvSource({"unica,PAUSADO", "recurrente,PAUSADO", "unica,DESCONOCIDO", "recurrente,DESCONOCIDO",
            "unica,''", "recurrente,''", "unica,'   '", "recurrente,'   '"})
    void desconocidoOVacioDevuelve400SinCambiarFilasNiAuditoria(String modalidad, String entrada) throws Exception {
        var registro = registro(modalidad, "ACTIVO");
        var antes = instantanea(registro.getIdRecordatorio());
        var respuesta = cambiar(registro, entrada, token, null, 400);
        assertThat(respuesta.get("codigo").asString()).isEqualTo("ERROR_VALIDACION");
        assertThat(respuesta.get("mensaje").asString()).isEqualTo("nuevoEstado: El estado debe ser ACTIVO, INACTIVO o COMPLETADO");
        assertThat(respuesta.size()).isEqualTo(3);
        assertThat(instantanea(registro.getIdRecordatorio())).isEqualTo(antes);
        verifyNoInteractions(correo, proveedor);
    }

    @Test void unaFilaExtraEnCatalogoNoHabilitaUnEstadoNoAdmitido() throws Exception {
        var extra = new Estado(); extra.setEntidad("RECORDATORIO"); extra.setNombre("PAUSADO"); estados.saveAndFlush(extra);
        var registro = registro("unica", "ACTIVO");
        var antes = instantanea(registro.getIdRecordatorio());
        assertThat(cambiar(registro, "PAUSADO", token, null, 400).get("codigo").asString()).isEqualTo("ERROR_VALIDACION");
        assertThat(instantanea(registro.getIdRecordatorio())).isEqualTo(antes);
    }

    @ParameterizedTest @CsvSource({"' activo ',ACTIVO", "' inactivo ',INACTIVO", "' completado ',COMPLETADO"})
    void estadosValidosConservanLaNormalizacionYLaOperacion(String entrada, String esperado) throws Exception {
        var registro = registro("unica", "ACTIVO");
        var respuesta = cambiar(registro, entrada, token, null, 200);
        assertThat(respuesta.get("estado").asString()).isEqualTo(esperado);
        assertThat(sql.queryForObject("SELECT e.nombre FROM recordatorio r JOIN estados e ON e.id_estado=r.estado_id WHERE r.id_recordatorio=?",
                String.class, registro.getIdRecordatorio())).isEqualTo(esperado);
        if (esperado.equals("COMPLETADO")) assertThat(respuesta.get("confirmadoPorId").asString()).isEqualTo(propietario.getIdUsuario().toString());
    }

    @ParameterizedTest @ValueSource(strings = {"ACTIVO", "INACTIVO", "COMPLETADO"})
    void faltaRealDeEstadoValidoConserva500YRevierteLaOperacion(String solicitado) throws Exception {
        var registro = registro("unica", solicitado.equals("ACTIVO") ? "INACTIVO" : "ACTIVO");
        var antes = instantanea(registro.getIdRecordatorio());
        String temporal = "PRUEBA_REC10_" + solicitado;
        assertThat(sql.update("UPDATE estados SET nombre=? WHERE entidad='RECORDATORIO' AND nombre=?", temporal, solicitado)).isEqualTo(1);
        try {
            var respuesta = cambiar(registro, solicitado, token, null, 500);
            assertThat(respuesta.get("codigo").asString()).isEqualTo("ESTADO_NO_CONFIGURADO");
            assertThat(instantanea(registro.getIdRecordatorio())).isEqualTo(antes);
        } finally { sql.update("UPDATE estados SET nombre=? WHERE entidad='RECORDATORIO' AND nombre=?", solicitado, temporal); }
    }

    @Test void parametroAusenteConservaElError400DeBinding() throws Exception {
        var registro = registro("unica", "ACTIVO");
        var antes = instantanea(registro.getIdRecordatorio());
        var respuesta = cambiar(registro, null, token, null, 400);
        assertThat(respuesta.get("codigo").asString()).isEqualTo("ERROR_VALIDACION");
        assertThat(respuesta.get("mensaje").asString()).isEqualTo("nuevoEstado: El parametro es obligatorio");
        assertThat(instantanea(registro.getIdRecordatorio())).isEqualTo(antes);
    }

    @ParameterizedTest @CsvSource({"ausente,401", "ajeno,403"})
    void permisosConservanPrecedenciaYSinEscrituras(String caso, int esperado) throws Exception {
        var registro = registro("unica", "ACTIVO");
        var antes = instantanea(registro.getIdRecordatorio());
        String credencial = caso.equals("ausente") ? null : jwt.generarToken(ajeno);
        cambiar(registro, "PAUSADO", credencial, null, esperado);
        assertThat(instantanea(registro.getIdRecordatorio())).isEqualTo(antes);
    }

    @Test void completarUnaSerieSigueConfirmandoSoloLaOcurrenciaElegida() throws Exception {
        var registro = registro("recurrente", "ACTIVO");
        var idOcurrencia = sql.queryForObject("SELECT id_ocurrencia FROM ocurrencia_recordatorio WHERE recordatorio_id=? ORDER BY fecha_programada LIMIT 1",
                UUID.class, registro.getIdRecordatorio());
        var respuesta = cambiar(registro, " completado ", token, idOcurrencia, 200);
        assertThat(respuesta.get("estado").asString()).isEqualTo("ACTIVO");
        assertThat(respuesta.get("situacionTemporal").asString()).isEqualTo("COMPLETADO");
        assertThat(sql.queryForObject("SELECT count(*) FROM ocurrencia_recordatorio WHERE recordatorio_id=? AND confirmado_en IS NOT NULL",
                Long.class, registro.getIdRecordatorio())).isEqualTo(1);
    }

    private JsonNode cambiar(Recordatorio registro, String estado, String credencial, UUID ocurrencia, int esperado) throws Exception {
        String ruta = "/recordatorios/" + registro.getIdRecordatorio() + "/estado";
        var peticion = patch(ruta).servletPath(ruta);
        if (estado != null) peticion.param("nuevoEstado", estado);
        if (credencial != null) peticion.header("Authorization", "Bearer " + credencial);
        if (ocurrencia != null) peticion.param("idOcurrencia", ocurrencia.toString());
        var respuesta = http.perform(peticion).andReturn().getResponse();
        assertThat(respuesta.getStatus()).as("Cambio a %s: %s", estado, respuesta.getContentAsString()).isEqualTo(esperado);
        return json.readTree(respuesta.getContentAsString());
    }
    private Usuario usuario() {
        var usuario = new Usuario(); usuario.setNombre("Prueba REC-10"); usuario.setEmail("rec10-" + UUID.randomUUID() + "@example.test");
        usuario.setPasswordHash("hash-fixture"); return usuarios.saveAndFlush(usuario);
    }
    private Recordatorio registro(String modalidad, String estado) {
        var registro = new Recordatorio(); registro.setMascota(mascota); registro.setCreadoPor(propietario);
        registro.setTitulo("Prueba de estados"); registro.setTipo("OTRO"); registro.setModalidad(modalidad); registro.setFechaHoraInicio(ahora);
        registro.setEstado(estados.findByEntidadAndNombre("RECORDATORIO", estado).orElseThrow());
        if (modalidad.equals("recurrente")) {
            registro.setIntervaloValor(1); registro.setIntervaloUnidad("dias");
            registro.setUltimaFechaGenerada(ahora.atZone(CalculadorOcurrencias.ZONA).toLocalDate().plusDays(11));
        }
        var guardado = registros.saveAndFlush(registro);
        if (modalidad.equals("recurrente")) {
            var filas = new ArrayList<OcurrenciaRecordatorio>();
            for (int i = 0; i < 12; i++) {
                var fila = new OcurrenciaRecordatorio(); fila.setRecordatorio(guardado); fila.setFechaProgramada(ahora.plusSeconds(86400L * i)); filas.add(fila);
            }
            ocurrencias.saveAllAndFlush(filas);
        }
        return guardado;
    }
    private Map<String, Object> instantanea(UUID id) {
        return Map.of("registro", sql.queryForMap("SELECT * FROM recordatorio WHERE id_recordatorio=?", id),
                "ocurrencias", sql.queryForList("SELECT * FROM ocurrencia_recordatorio WHERE recordatorio_id=? ORDER BY fecha_programada,id_ocurrencia", id),
                "logs", sql.queryForObject("SELECT count(*) FROM log_auditoria WHERE id_entidad=?", Long.class, id),
                "pendientes", sql.queryForObject("SELECT count(*) FROM evento_auditoria_pendiente WHERE id_entidad=?", Long.class, id));
    }
}
