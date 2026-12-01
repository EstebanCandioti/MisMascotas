package com.MisMascotas.backend.Service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.BadCredentialsException;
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

import com.MisMascotas.backend.Entity.RefreshToken;
import com.MisMascotas.backend.Entity.Usuario;
import com.MisMascotas.backend.Repository.CodigoVerificacionRepository;
import com.MisMascotas.backend.Repository.RefreshTokenRepository;
import com.MisMascotas.backend.Repository.UsuarioRepository;
import com.MisMascotas.backend.Security.JwtService;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Reactivación preparada por SQL y carreras con el servicio real; nunca usa la base QA. */
@SpringBootTest(properties="spring.datasource.hikari.maximum-pool-size=12")
@AutoConfigureMockMvc
@ActiveProfiles("ci")
@Testcontainers
@DirtiesContext(classMode=DirtiesContext.ClassMode.AFTER_CLASS)
class CicloCuentaPostgresIT {
    @Container
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17.6")
            .withDatabaseName("ciclo_cuenta").withUsername("qa_ci").withPassword("clave-ficticia-exclusiva-ci");
    @DynamicPropertySource
    static void configurarBase(DynamicPropertyRegistry propiedades) {
        propiedades.add("spring.datasource.url",postgres::getJdbcUrl);
        propiedades.add("spring.datasource.username",postgres::getUsername);
        propiedades.add("spring.datasource.password",postgres::getPassword);
    }
    @Autowired DesactivacionCuentaService desactivacion;
    @Autowired UsuarioRepository usuarios;
    @Autowired CodigoVerificacionRepository codigos;
    @Autowired RefreshTokenService sesiones;
    @Autowired PasswordEncoder contrasenas;
    @Autowired JwtService jwt;
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate sql;
    @Autowired JsonMapper json;
    @MockitoSpyBean RefreshTokenRepository refresh;
    @MockitoBean EmailService correo;
    @MockitoBean Clock reloj;
    Usuario cuenta;
    final String password="Clave-ficticia-exclusiva-ciclo!";

    @BeforeEach
    void preparar() {
        when(reloj.instant()).thenAnswer(invocacion -> Instant.now());
        cuenta=new Usuario(); cuenta.setNombre("Prueba del ciclo de sesiones");
        cuenta.setEmail("ciclo-"+UUID.randomUUID()+"@example.test");
        cuenta.setPasswordHash(contrasenas.encode(password)); cuenta.setActivo(true);
        cuenta=usuarios.saveAndFlush(cuenta);
    }

    @Test
    void variasSesionesNoRevivenYUnLoginConDosFactoresNuevoSiFunciona() throws Exception {
        var primera=iniciarSesion();
        var segunda=iniciarSesion();
        var pendiente=iniciarLogin();
        var antes=codigos.findFirstByUsuario_IdUsuarioAndUsadoFalseOrderByCreadoEnDesc(cuenta.getIdUsuario()).orElseThrow();
        desactivacion.desactivar(cuenta.getIdUsuario(),0L);
        comprobarSinCredencialesVigentes();
        for (var sesion:List.of(primera,segunda)) rechazarSesion(sesion);
        assertThat(verificar(pendiente,antes.getCodigo()).getResponse().getStatus()).isEqualTo(401);
        assertThat(sql.queryForObject("SELECT intentos_verificacion FROM codigo_verificacion WHERE id_codigo=?",Integer.class,antes.getIdCodigo())).isZero();

        sql.update("UPDATE usuario SET activo=true WHERE id_usuario=?",cuenta.getIdUsuario());
        assertThat(sql.queryForObject("SELECT version_sesion FROM usuario WHERE id_usuario=?",Long.class,cuenta.getIdUsuario())).isEqualTo(1L);
        for (var sesion:List.of(primera,segunda)) rechazarSesion(sesion);
        assertThat(verificar(pendiente,antes.getCodigo()).getResponse().getStatus()).isEqualTo(401);
        // La preparación de reactivación no agrega una ruta pública ni cambia la versión.
        when(reloj.instant()).thenReturn(Instant.now().plusSeconds(60));
        var nuevo=iniciarSesion();
        assertThat(jwt.extraerVersionSesion(nuevo.path("accessToken").asText())).isEqualTo(1L);
        assertThat(perfil(nuevo.path("accessToken").asText()).getResponse().getStatus()).isEqualTo(200);
        assertThat(renovar(nuevo.path("refreshToken").asText()).getResponse().getStatus()).isEqualTo(200);
        for (var sesion:List.of(primera,segunda)) rechazarSesion(sesion);
    }

    @ParameterizedTest
    @ValueSource(strings={"DESACTIVACION","RENOVACION"})
    void desactivacionYRenovacionSeCoordinanEnAmbosOrdenes(String primera) throws Exception {
        var original=sesiones.emitirParaUsuario(cuenta);
        String accesoAnterior=jwt.generarToken(cuenta);
        var bloqueada=new CountDownLatch(1);
        var continuar=new CountDownLatch(1);
        if (primera.equals("DESACTIVACION")) detenerRevocacion(bloqueada,continuar);
        else detenerEmision(bloqueada,continuar);
        try (var hilos=Executors.newFixedThreadPool(2)) {
            java.util.concurrent.Future<?> baja;
            java.util.concurrent.Future<MvcResult> renovacion;
            if (primera.equals("DESACTIVACION")) {
                baja=hilos.submit(() -> desactivacion.desactivar(cuenta.getIdUsuario(),0L));
                assertThat(bloqueada.await(5,TimeUnit.SECONDS)).isTrue();
                renovacion=hilos.submit(() -> renovar(original.token()));
            } else {
                renovacion=hilos.submit(() -> renovar(original.token()));
                assertThat(bloqueada.await(5,TimeUnit.SECONDS)).isTrue();
                baja=hilos.submit(() -> desactivacion.desactivar(cuenta.getIdUsuario(),0L));
            }
            try { esperarBloqueoDeCuenta(); }
            finally { continuar.countDown(); }
            baja.get(10,TimeUnit.SECONDS);
            var resultado=renovacion.get(10,TimeUnit.SECONDS).getResponse();
            assertThat(resultado.getStatus()).isEqualTo(primera.equals("RENOVACION")?200:401);
            comprobarSinCredencialesVigentes();
            assertThat(perfil(accesoAnterior).getResponse().getStatus()).isEqualTo(401);
            assertThat(renovar(original.token()).getResponse().getStatus()).isEqualTo(401);
            if (resultado.getStatus()==200) rechazarSesion(json.readTree(resultado.getContentAsString()));
        } finally { continuar.countDown(); }
    }

    @ParameterizedTest
    @ValueSource(strings={"DESACTIVACION","DOS_FACTORES"})
    void desactivacionYConfirmacionDosFactoresSeCoordinanEnAmbosOrdenes(String primera) throws Exception {
        var preauth=iniciarLogin();
        String codigo=codigos.findFirstByUsuario_IdUsuarioAndUsadoFalseOrderByCreadoEnDesc(cuenta.getIdUsuario()).orElseThrow().getCodigo();
        sesiones.emitirParaUsuario(cuenta);
        var bloqueada=new CountDownLatch(1);
        var continuar=new CountDownLatch(1);
        if (primera.equals("DESACTIVACION")) detenerRevocacion(bloqueada,continuar);
        else detenerEmision(bloqueada,continuar);
        try (var hilos=Executors.newFixedThreadPool(2)) {
            java.util.concurrent.Future<?> baja;
            java.util.concurrent.Future<MvcResult> verificacion;
            if (primera.equals("DESACTIVACION")) {
                baja=hilos.submit(() -> desactivacion.desactivar(cuenta.getIdUsuario(),0L));
                assertThat(bloqueada.await(5,TimeUnit.SECONDS)).isTrue();
                verificacion=hilos.submit(() -> verificar(preauth,codigo));
            } else {
                verificacion=hilos.submit(() -> verificar(preauth,codigo));
                assertThat(bloqueada.await(5,TimeUnit.SECONDS)).isTrue();
                baja=hilos.submit(() -> desactivacion.desactivar(cuenta.getIdUsuario(),0L));
            }
            try { esperarBloqueoDeCuenta(); }
            finally { continuar.countDown(); }
            baja.get(10,TimeUnit.SECONDS);
            var resultado=verificacion.get(10,TimeUnit.SECONDS).getResponse();
            assertThat(resultado.getStatus()).isEqualTo(primera.equals("DOS_FACTORES")?200:401);
            comprobarSinCredencialesVigentes();
            if (resultado.getStatus()==200) rechazarSesion(json.readTree(resultado.getContentAsString()));
            assertThat(verificar(preauth,codigo).getResponse().getStatus()).isEqualTo(401);
        } finally { continuar.countDown(); }
    }

    @RepeatedTest(3)
    void dosDesactivacionesSimultaneasHacenUnaSolaTransicion() throws Exception {
        sesiones.emitirParaUsuario(cuenta);
        iniciarLogin();
        var preparados=new CountDownLatch(2);
        var inicio=new CountDownLatch(1);
        try (var hilos=Executors.newFixedThreadPool(2)) {
            var tareas=new java.util.ArrayList<java.util.concurrent.Future<String>>();
            for (int i=0;i<2;i++) tareas.add(hilos.submit(() -> {
                preparados.countDown();
                if (!inicio.await(5,TimeUnit.SECONDS)) throw new IllegalStateException("No empezó la carrera");
                try { desactivacion.desactivar(cuenta.getIdUsuario(),0L); return "DESACTIVADA"; }
                catch (BadCredentialsException ex) { return "RECHAZADA"; }
            }));
            assertThat(preparados.await(5,TimeUnit.SECONDS)).isTrue(); inicio.countDown();
            assertThat(List.of(tareas.get(0).get(10,TimeUnit.SECONDS),tareas.get(1).get(10,TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder("DESACTIVADA","RECHAZADA");
        }
        comprobarSinCredencialesVigentes();
    }

    private void detenerRevocacion(CountDownLatch bloqueada,CountDownLatch continuar) {
        doAnswer(invocacion -> {
            bloqueada.countDown();
            if (!continuar.await(10,TimeUnit.SECONDS)) throw new IllegalStateException("No se liberó la desactivación");
            return mockingDetails(refresh).getMockCreationSettings().getDefaultAnswer().answer(invocacion);
        }).when(refresh).revocarActivosPorUsuario(eq(cuenta.getIdUsuario()),any());
    }

    private void detenerEmision(CountDownLatch bloqueada,CountDownLatch continuar) {
        doAnswer(invocacion -> {
            bloqueada.countDown();
            if (!continuar.await(10,TimeUnit.SECONDS)) throw new IllegalStateException("No se liberó la emisión");
            return mockingDetails(refresh).getMockCreationSettings().getDefaultAnswer().answer(invocacion);
        }).when(refresh).save(any(RefreshToken.class));
    }

    private void esperarBloqueoDeCuenta() throws Exception {
        long limite=System.nanoTime()+TimeUnit.SECONDS.toNanos(5);
        while (System.nanoTime()<limite) {
            int pendientes=sql.queryForObject("SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() "
                    +"AND wait_event_type='Lock' AND query LIKE '%usuario%'",Integer.class);
            if (pendientes>0) return;
            Thread.sleep(10);
        }
        throw new AssertionError("La operación concurrente no esperó por la cuenta");
    }

    private void comprobarSinCredencialesVigentes() {
        assertThat(sql.queryForObject("SELECT activo FROM usuario WHERE id_usuario=?",Boolean.class,cuenta.getIdUsuario())).isFalse();
        assertThat(sql.queryForObject("SELECT version_sesion FROM usuario WHERE id_usuario=?",Long.class,cuenta.getIdUsuario())).isEqualTo(1L);
        assertThat(sql.queryForObject("SELECT count(*) FROM refresh_token WHERE usuario_id=? AND revocado_en IS NULL",Integer.class,cuenta.getIdUsuario())).isZero();
        assertThat(sql.queryForObject("SELECT count(*) FROM codigo_verificacion WHERE usuario_id=? AND usado=false",Integer.class,cuenta.getIdUsuario())).isZero();
        assertThat(sql.queryForObject("SELECT count(*) FROM evento_auditoria_pendiente WHERE id_entidad=? AND tipo_accion='DEACTIVATE'",Integer.class,cuenta.getIdUsuario())).isEqualTo(1);
    }

    private JsonNode iniciarSesion() throws Exception {
        String token=iniciarLogin();
        String codigo=codigos.findFirstByUsuario_IdUsuarioAndUsadoFalseOrderByCreadoEnDesc(cuenta.getIdUsuario()).orElseThrow().getCodigo();
        var respuesta=verificar(token,codigo).getResponse();
        assertThat(respuesta.getStatus()).isEqualTo(200);
        return json.readTree(respuesta.getContentAsString());
    }

    private String iniciarLogin() throws Exception {
        var respuesta=mvc.perform(post("/auth/login").servletPath("/auth/login").contentType("application/json")
                .content(json.writeValueAsString(java.util.Map.of("email",cuenta.getEmail(),"password",password)))).andReturn().getResponse();
        assertThat(respuesta.getStatus()).isEqualTo(200);
        return json.readTree(respuesta.getContentAsString()).path("token").asText();
    }
    private MvcResult verificar(String token,String codigo) throws Exception {
        return mvc.perform(post("/auth/verificar-codigo").servletPath("/auth/verificar-codigo")
                .header("Authorization","Bearer "+token).contentType("application/json")
                .content(json.writeValueAsString(java.util.Map.of("codigo",codigo)))).andReturn();
    }
    private MvcResult renovar(String token) throws Exception {
        return mvc.perform(post("/auth/refresh").servletPath("/auth/refresh").contentType("application/json")
                .content(json.writeValueAsString(java.util.Map.of("refreshToken",token)))).andReturn();
    }
    private MvcResult perfil(String token) throws Exception {
        return mvc.perform(get("/usuario/me").servletPath("/usuario/me").header("Authorization","Bearer "+token)).andReturn();
    }
    private void rechazarSesion(JsonNode sesion) throws Exception {
        assertThat(perfil(sesion.path("accessToken").asText()).getResponse().getStatus()).isEqualTo(401);
        assertThat(renovar(sesion.path("refreshToken").asText()).getResponse().getStatus()).isEqualTo(401);
    }
}
