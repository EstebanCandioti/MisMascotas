package com.MisMascotas.backend.Controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.json.JsonMapper;
import com.MisMascotas.backend.DTO.LoginResponseDTO;
import com.MisMascotas.backend.Exception.GlobalExceptionHandler;
import com.MisMascotas.backend.Service.*;

/** Comprueba el binding HTTP real y que los rechazos ocurran antes de llamar al negocio. */
class ErroresEntradaControllerTests {
    private static final String ID = "4095be22-38be-4e83-a35a-050c7fa73a67";
    private final AuthService auth = mock(AuthService.class);
    private final UsuarioAutenticadoService autenticado = mock(UsuarioAutenticadoService.class);
    private final MascotaService mascotas = mock(MascotaService.class);
    private final AlbumService albumes = mock(AlbumService.class);
    private final FotoService fotos = mock(FotoService.class);
    private final BadgeService badges = mock(BadgeService.class);
    private final EventoClinicoService eventos = mock(EventoClinicoService.class);
    private final RecordatorioService recordatorios = mock(RecordatorioService.class);
    private final LogAuditoriaService auditoria = mock(LogAuditoriaService.class);
    private final SuscripcionService suscripciones = mock(SuscripcionService.class);
    private final SuscripcionConsultaService consulta = mock(SuscripcionConsultaService.class);
    private final SuscripcionCancelacionService cancelacion = mock(SuscripcionCancelacionService.class);
    private final CuidadoCompartidoService cuidado = mock(CuidadoCompartidoService.class);
    private final CuidadoCompartidoConsultaService bandeja = mock(CuidadoCompartidoConsultaService.class);
    private MockMvc http;

    @BeforeEach
    void preparar() {
        http = MockMvcBuilders.standaloneSetup(
                new AuthController(auth), new MascotaController(mascotas, autenticado),
                new AlbumController(albumes, autenticado), new FotoController(fotos, autenticado),
                new BadgeController(badges, autenticado), new EventoClinicoController(eventos, autenticado),
                new RecordatorioController(recordatorios, autenticado), new LogAuditoriaController(auditoria),
                new SuscripcionController(suscripciones, autenticado, consulta, cancelacion),
                new CuidadoCompartidoController(cuidado, bandeja, autenticado))
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    @ParameterizedTest
    @CsvSource({"/mascotas/no-es-uuid,id", "/albumes/no-es-uuid,id", "/fotos/no-es-uuid,id",
            "/badges/no-es-uuid,id", "/eventos-clinicos/no-es-uuid,id", "/recordatorios/no-es-uuid,id",
            "/mascotas/no-es-uuid/albumes,mascotaId", "/albumes/no-es-uuid/fotos,albumId"})
    void uuidInvalidoEnRutaDevuelveValidacionSinEjecutarServicios(String ruta, String campo) throws Exception {
        var respuesta = error(http.perform(get(ruta)), 400, "ERROR_VALIDACION");
        respuesta.andExpect(jsonPath("$.mensaje").value(campo + ": El identificador debe ser un UUID valido"));
        sinServicios();
    }

    @Test
    void uuidInvalidoEnQueryNoCambiaEstado() throws Exception {
        error(http.perform(patch("/recordatorios/" + ID + "/estado")
                .param("nuevoEstado", "ACTIVO").param("idOcurrencia", "no-es-uuid")), 400, "ERROR_VALIDACION")
                .andExpect(jsonPath("$.mensaje").value("idOcurrencia: El identificador debe ser un UUID valido"));
        sinServicios();
    }

    @ParameterizedTest
    @CsvSource({"page,abc", "accion,INVENTADA", "desde,no-es-fecha"})
    void otrosTiposInvalidosEnQueryDevuelvenValidacion(String campo, String valor) throws Exception {
        error(http.perform(get("/auditoria").param(campo, valor)), 400, "ERROR_VALIDACION")
                .andExpect(jsonPath("$.mensaje").value(campo + ": El valor no tiene un formato valido"));
        sinServicios();
    }

    @Test
    void faltaNuevoEstadoNoEjecutaElCambio() throws Exception {
        error(http.perform(patch("/recordatorios/" + ID + "/estado")), 400, "ERROR_VALIDACION")
                .andExpect(jsonPath("$.mensaje").value("nuevoEstado: El parametro es obligatorio"));
        sinServicios();
    }

    @ParameterizedTest
    @ValueSource(strings = {"/auth/login", "/auth/register", "/mascotas", "/albumes/" + ID + "/fotos",
            "/mascotas/" + ID + "/recordatorios"})
    void jsonRotoSeRechazaAntesDelServicio(String ruta) throws Exception {
        error(http.perform(post(ruta).contentType(MediaType.APPLICATION_JSON).content("{\"dato\":")),
                400, "ERROR_VALIDACION");
        sinServicios();
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "null"})
    void cuerpoAusenteONuloDevuelve400(String cuerpo) throws Exception {
        error(http.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON).content(cuerpo)),
                400, "ERROR_VALIDACION");
        sinServicios();
    }

    @ParameterizedTest
    @ValueSource(strings = {"/auth/login", "/mascotas", "/albumes/" + ID + "/fotos"})
    void tiposDeContenidoNoAdmitidosDevuelven415(String ruta) throws Exception {
        error(http.perform(post(ruta).contentType(MediaType.TEXT_PLAIN).content("contenido de prueba")),
                415, "TIPO_CONTENIDO_NO_SOPORTADO")
                .andExpect(header().string("Accept", org.hamcrest.Matchers.containsString("application/json")));
        sinServicios();
    }

    @ParameterizedTest
    @CsvSource({"application/xml,<login/>", "application/octet-stream,datos"})
    void otrosFormatosTampocoSeHabilitan(String tipo, String cuerpo) throws Exception {
        error(http.perform(post("/auth/login").contentType(tipo).content(cuerpo)),
                415, "TIPO_CONTENIDO_NO_SOPORTADO");
        sinServicios();
    }

    @Test
    void jsonValidoConservaElLogin() throws Exception {
        when(auth.autenticarCredenciales(any())).thenReturn(new LoginResponseDTO("preauth-de-prueba", "Codigo enviado"));
        http.perform(post("/auth/login").contentType("application/json;charset=UTF-8")
                .content("{\"email\":\"prueba@example.test\",\"password\":\"ClaveQa2026\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.token").value("preauth-de-prueba"));
        verify(auth).autenticarCredenciales(any());
    }

    @Test
    void jsonCompatibleConSufijoSeSigueAceptando() throws Exception {
        when(auth.autenticarCredenciales(any())).thenReturn(new LoginResponseDTO("preauth-de-prueba", "Codigo enviado"));
        http.perform(post("/auth/login").contentType("application/vnd.mismascotas+json")
                .content("{\"email\":\"prueba@example.test\",\"password\":\"ClaveQa2026\"}"))
                .andExpect(status().isOk());
        verify(auth).autenticarCredenciales(any());
    }

    @Test
    void queryOpcionalAusenteSigueLlegandoAlServicio() throws Exception {
        when(autenticado.obtenerIdUsuario(any())).thenReturn(UUID.fromString(ID));
        http.perform(patch("/recordatorios/" + ID + "/estado").param("nuevoEstado", "ACTIVO"))
                .andExpect(status().isOk());
        verify(recordatorios).cambiarEstado(UUID.fromString(ID), "ACTIVO", UUID.fromString(ID), null);
    }

    @ParameterizedTest
    @CsvSource({"fecha,fecha: La fecha no tiene un formato valido o no existe",
            "valorPeso,valorPeso: El valor de peso debe ser numerico"})
    void conservaMensajesEspecificosClinicos(String campo, String mensaje) throws Exception {
        String cuerpo = campo.equals("fecha") ? "{\"fecha\":\"invalida\"}" : "{\"valorPeso\":\"invalido\"}";
        error(http.perform(post("/mascotas/" + ID + "/eventos-clinicos")
                .contentType(MediaType.APPLICATION_JSON).content(cuerpo)), 400, "ERROR_VALIDACION")
                .andExpect(jsonPath("$.mensaje").value(mensaje));
        sinServicios();
    }

    @Test
    void conservaMensajeDeFechaNacimiento() throws Exception {
        error(http.perform(post("/mascotas").contentType(MediaType.APPLICATION_JSON)
                .content("{\"fechaNacimiento\":\"invalida\"}")), 400, "ERROR_VALIDACION")
                .andExpect(jsonPath("$.mensaje").value("fechaNacimiento: La fecha de nacimiento no tiene un formato valido o no existe"));
        sinServicios();
    }

    @ParameterizedTest
    @CsvSource({"intervaloValor,intervaloValor: debe ser un entero válido",
            "fechaHoraInicio,fechaHoraInicio: debe ser un instante ISO 8601 válido",
            "fechaFin,fechaFin: debe ser un instante ISO 8601 válido"})
    void conservaMensajesEspecificosDeRecurrencias(String campo, String mensaje) throws Exception {
        error(http.perform(post("/mascotas/" + ID + "/recordatorios").contentType(MediaType.APPLICATION_JSON)
                .content("{\"" + campo + "\":\"invalido\"}")), 400, "ERROR_VALIDACION")
                .andExpect(jsonPath("$.mensaje").value(mensaje));
        sinServicios();
    }

    @Test
    void conservaUuidDeSuscripcion() throws Exception {
        error(http.perform(post("/suscripciones/no-es-uuid/cancelar")), 400, "ERROR_VALIDACION")
                .andExpect(jsonPath("$.mensaje").value("idSuscripcion: El identificador debe ser un UUID valido"));
        sinServicios();
    }

    @ParameterizedTest
    @ValueSource(strings = {"{", "{\"perfil\":\"INVENTADO\"}"})
    void conservaJsonYPerfilDeCuidado(String cuerpo) throws Exception {
        error(http.perform(post("/cuidado-compartido/invitaciones").contentType(MediaType.APPLICATION_JSON)
                .content(cuerpo)), 400, "ERROR_VALIDACION")
                .andExpect(jsonPath("$.mensaje").value("El JSON, perfil o identificador no tiene un formato valido"));
        sinServicios();
    }

    @Test
    void conservaUuidDeCuidado() throws Exception {
        error(http.perform(get("/cuidado-compartido/invitaciones/no-es-uuid")), 400, "ERROR_VALIDACION")
                .andExpect(jsonPath("$.mensaje").value("El JSON, perfil o identificador no tiene un formato valido"));
        sinServicios();
    }

    @Test
    void validacionDelDtoSigueFuncionando() throws Exception {
        error(http.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"invalido\",\"password\":\"clave\"}")), 400, "ERROR_VALIDACION");
        sinServicios();
    }

    @Test
    void noExponeDatosDelCuerpoEnElErrorDeJson() throws Exception {
        MvcResult respuesta = error(http.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"password\":\"dato-privado-de-prueba\",\"email\":")), 400, "ERROR_VALIDACION").andReturn();
        assertThat(respuesta.getResponse().getContentAsString()).doesNotContain("dato-privado-de-prueba");
        sinServicios();
    }

    @Test
    void metodoNoPermitidoConservaSuContrato() throws Exception {
        error(http.perform(put("/auth/login")), 405, "METODO_NO_PERMITIDO")
                .andExpect(header().string("Allow", "POST"));
        sinServicios();
    }

    private ResultActions error(ResultActions respuesta, int estado, String codigo) throws Exception {
        respuesta.andExpect(status().is(estado)).andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.codigo").value(codigo)).andExpect(jsonPath("$.mensaje").isNotEmpty())
                .andExpect(jsonPath("$.timestamp").isString());
        var cuerpo = JsonMapper.builder().build().readTree(respuesta.andReturn().getResponse().getContentAsString());
        var campos = new java.util.HashSet<String>();
        cuerpo.propertyNames().forEach(campos::add);
        assertThat(campos).isEqualTo(Set.of("codigo", "mensaje", "timestamp"));
        assertThat(Instant.parse(cuerpo.get("timestamp").asString())).isNotNull();
        return respuesta;
    }

    private void sinServicios() {
        verifyNoInteractions(auth, autenticado, mascotas, albumes, fotos, badges, eventos, recordatorios,
                auditoria, suscripciones, consulta, cancelacion, cuidado, bandeja);
    }
}
