package com.MisMascotas.backend.Controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.json.JsonMapper;
import com.MisMascotas.backend.DTO.*;
import com.MisMascotas.backend.Exception.GlobalExceptionHandler;
import com.MisMascotas.backend.Service.*;

class LimitesEntradaControllerTests {
    private static final UUID ID = UUID.fromString("a56fa555-0884-458c-9ceb-e01bf0f3efcd");
    private final AuthService auth = mock(AuthService.class);
    private final BadgeService badges = mock(BadgeService.class);
    private final FotoService fotos = mock(FotoService.class);
    private final UsuarioAutenticadoService actor = mock(UsuarioAutenticadoService.class);
    private final JsonMapper json = JsonMapper.builder().build();
    private MockMvc http;

    @BeforeEach void preparar() {
        http = MockMvcBuilders.standaloneSetup(new AuthController(auth), new BadgeController(badges, actor),
                new FotoController(fotos, actor)).setControllerAdvice(new GlobalExceptionHandler()).build();
        when(actor.obtenerIdUsuario(any())).thenReturn(ID);
        when(auth.registrar(any())).thenReturn(new LoginResponseDTO("preauth-de-prueba", "Codigo enviado"));
        when(badges.crear(any(), any())).thenAnswer(i -> {
            var solicitud = i.getArgument(0, BadgeRequestDTO.class);
            return new BadgeResponseDTO(ID, ID, solicitud.texto(), solicitud.emoji());
        });
        when(fotos.crear(any(), any(), any())).thenAnswer(i -> {
            var solicitud = i.getArgument(1, FotoRequestDTO.class);
            return new FotoResponseDTO(ID, ID, solicitud.urlArchivo(), solicitud.formato(), ID, Instant.now());
        });
    }

    @ParameterizedTest @CsvSource({"texto,100", "emoji,10", "formato,20", "nombre,100", "email,150"})
    void excesoSeRechazaAntesDeLosServicios(String campo, int maximo) throws Exception {
        var respuesta = http.perform(post(ruta(campo)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(datos(campo, valor(campo, maximo + 1)))))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.codigo").value("ERROR_VALIDACION"))
                .andExpect(jsonPath("$.mensaje").value(campo + ": No puede superar los " + maximo + " caracteres"))
                .andReturn();
        assertThat(json.readTree(respuesta.getResponse().getContentAsString()).size()).isEqualTo(3);
        verifyNoInteractions(auth, badges, fotos, actor);
    }

    @ParameterizedTest @CsvSource({"texto,100", "emoji,10", "formato,20", "nombre,100", "email,150"})
    void limiteExactoContinuaAlServicio(String campo, int maximo) throws Exception {
        http.perform(post(ruta(campo)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(datos(campo, valor(campo, maximo)))))
                .andExpect(status().is(campo.equals("nombre") || campo.equals("email") ? 200 : 201));
    }

    @ParameterizedTest @CsvSource({"texto,100", "emoji,10", "formato,20", "nombre,100"})
    void unicodeCuentaComoEnPostgresql(String campo, int maximo) throws Exception {
        String valor = "🐾".repeat(maximo);
        http.perform(post(ruta(campo)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(datos(campo, valor))))
                .andExpect(status().is(campo.equals("nombre") ? 200 : 201));
    }

    @ParameterizedTest @CsvSource({"texto,100", "emoji,10", "formato,20", "nombre,100"})
    void unicodeExcedidoSeRechazaSinServicios(String campo, int maximo) throws Exception {
        http.perform(post(ruta(campo)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(datos(campo, "🐾".repeat(maximo + 1)))))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.codigo").value("ERROR_VALIDACION"));
        verifyNoInteractions(auth, badges, fotos, actor);
    }

    @ParameterizedTest @ValueSource(strings = {"emoji", "formato"})
    void opcionalesNulosConservanSuContrato(String campo) throws Exception {
        http.perform(post(ruta(campo)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(datos(campo, null)))).andExpect(status().isCreated());
    }

    @Test void sinBearerNoInvocaElServicioDeVerificacion() throws Exception {
        http.perform(post("/auth/verificar-codigo").contentType(MediaType.APPLICATION_JSON).content("{\"codigo\":\"123456\"}"))
                .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.codigo").value("NO_AUTENTICADO"))
                .andExpect(jsonPath("$.mensaje").value("Credenciales invalidas"));
        verifyNoInteractions(auth);
    }

    @ParameterizedTest @ValueSource(strings = {"Basic credencial", "Token credencial", "Bearer", "Bearer ", "Bearer    "})
    void esquemaIncorrectoOVacioNoInvocaElServicioDeVerificacion(String cabecera) throws Exception {
        http.perform(post("/auth/verificar-codigo").header("Authorization", cabecera)
                .contentType(MediaType.APPLICATION_JSON).content("{\"codigo\":\"123456\"}"))
                .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.codigo").value("NO_AUTENTICADO"));
        verifyNoInteractions(auth);
    }

    @Test void tokenRechazadoPorElServicioMantieneEl401() throws Exception {
        when(auth.validarCodigoYCrearSesion(anyString(), any())).thenThrow(new BadCredentialsException("Token invalido"));
        http.perform(post("/auth/verificar-codigo").header("Authorization", "Bearer token-invalido")
                .contentType(MediaType.APPLICATION_JSON).content("{\"codigo\":\"123456\"}"))
                .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.codigo").value("NO_AUTENTICADO"));
    }

    @Test void mensajeParecidoAEmailDuplicadoNoDecideElEstadoHttp() throws Exception {
        when(auth.registrar(any())).thenThrow(new IllegalArgumentException("Un valor ya esta registrado"));
        http.perform(post("/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(datos("nombre", "Prueba"))))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.codigo").value("ERROR_NEGOCIO"));
    }

    private String ruta(String campo) {
        return switch (campo) {
            case "texto", "emoji" -> "/mascotas/" + ID + "/badges";
            case "formato" -> "/albumes/" + ID + "/fotos";
            default -> "/auth/register";
        };
    }

    private Map<String, Object> datos(String campo, String valor) {
        var datos = new HashMap<String, Object>();
        switch (campo) {
            case "texto", "emoji" -> { datos.put("mascotaId", ID); datos.put("texto", "Sociable"); datos.put("emoji", "★"); }
            case "formato" -> { datos.put("urlArchivo", "https://example.test/foto.jpg"); datos.put("formato", "jpg"); }
            default -> { datos.put("nombre", "Prueba"); datos.put("email", "prueba@example.test"); datos.put("password", "ClaveQa2026"); }
        }
        datos.put(campo, valor);
        return datos;
    }

    private String valor(String campo, int longitud) {
        return campo.equals("email") ? "a".repeat(64) + "@" + "b".repeat(63) + "." + "c".repeat(longitud - 129) : "x".repeat(longitud);
    }
}
