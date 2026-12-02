package com.MisMascotas.backend.Service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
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
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import com.MisMascotas.backend.Entity.*;
import com.MisMascotas.backend.Repository.*;
import com.MisMascotas.backend.Integration.MercadoPagoGateway;
import com.MisMascotas.backend.Integration.MercadoPagoGateway.PreapprovalConsultado;
import com.MisMascotas.backend.Security.JwtService;
import tools.jackson.databind.json.JsonMapper;

/** HTTP real de Spring y PostgreSQL descartable; únicamente Mercado Pago se simula. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("ci")
@Testcontainers
@DirtiesContext(classMode=DirtiesContext.ClassMode.AFTER_CLASS)
class DesactivacionPropiaPostgresIT {
    @Container static final PostgreSQLContainer postgres=new PostgreSQLContainer("postgres:17.6")
            .withDatabaseName("desactivacion_http").withUsername("qa_ci").withPassword("clave-ficticia-exclusiva-ci");
    @DynamicPropertySource static void configurar(DynamicPropertyRegistry p) {
        p.add("spring.datasource.url",postgres::getJdbcUrl);
        p.add("spring.datasource.username",postgres::getUsername);
        p.add("spring.datasource.password",postgres::getPassword);
    }
    @Autowired MockMvc mvc;
    @Autowired UsuarioRepository usuarios;
    @Autowired SuscripcionRepository suscripciones;
    @Autowired EstadoRepository estados;
    @Autowired PagoRepository pagos;
    @Autowired RefreshTokenService sesiones;
    @Autowired SuscripcionReservaService reservas;
    @Autowired CodigoVerificacionRepository codigos;
    @Autowired JwtService jwt;
    @Autowired JdbcTemplate sql;
    @Autowired org.springframework.transaction.PlatformTransactionManager transacciones;
    @Autowired SuscripcionVencimientoService vencimientos;
    @Autowired JsonMapper json;
    @MockitoBean MercadoPagoGateway proveedor;
    @MockitoBean EmailService correo;
    @MockitoBean Clock reloj;
    @MockitoSpyBean EventoAuditoriaPendienteService auditoria;
    @MockitoSpyBean DesactivacionCuentaPropiaService flujo;
    Usuario cuenta,otra;
    String acceso;
    final Instant ahora=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS);
    final Map<String,PreapprovalConsultado> remotos=new HashMap<>();
    final Map<String,UUID> referencias=new HashMap<>();

    @BeforeEach void preparar() {
        remotos.clear(); referencias.clear();
        when(reloj.instant()).thenReturn(ahora);
        cuenta=usuario(); otra=usuario(); acceso=jwt.generarToken(cuenta);
        sesiones.emitirParaUsuario(cuenta); sesiones.emitirParaUsuario(cuenta); sesiones.emitirParaUsuario(otra);
        codigos.saveAndFlush(CodigoVerificacion.builder().usuario(cuenta).codigo("123456").creadoEn(ahora)
                .expiraEn(ahora.plusSeconds(600)).usado(false).build());
        when(proveedor.consultarPreapproval(anyString())).thenAnswer(i -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            return remotos.get(i.getArgument(0,String.class));
        });
        doAnswer(i -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            String id=i.getArgument(0);
            remotos.put(id,remoto(id,"cancelled"));
            return null;
        }).when(proveedor).cancelarPreapproval(anyString());
    }

    @ParameterizedTest @ValueSource(booleans={false,true})
    void desactivacionPropiaDevuelve204SinCuerpoYConservaLaOtraCuenta(boolean premiumManual) throws Exception {
        sql.update("UPDATE usuario SET es_premium=? WHERE id_usuario=?",premiumManual,cuenta.getIdUsuario());
        var ajenos=estado(otra.getIdUsuario());
        var r=eliminar(acceso,null);
        assertThat(r.getResponse().getStatus()).isEqualTo(204);
        assertThat(r.getResponse().getContentAsByteArray()).isEmpty();
        comprobarDesactivada();
        assertThat(estado(otra.getIdUsuario())).isEqualTo(ajenos);
        verifyNoInteractions(proveedor);
    }

    @Test void cuerpoYQueryNoPuedenSeleccionarOtraCuenta() throws Exception {
        var ajenos=estado(otra.getIdUsuario());
        var r=mvc.perform(delete("/usuario/me").servletPath("/usuario/me")
                .param("idUsuario",otra.getIdUsuario().toString()).header("Authorization","Bearer "+acceso)
                .contentType("application/json").content("{\"idUsuario\":\""+otra.getIdUsuario()+"\"}")).andReturn();
        assertThat(r.getResponse().getStatus()).isEqualTo(204);
        comprobarDesactivada();
        assertThat(estado(otra.getIdUsuario())).isEqualTo(ajenos);
    }

    @ParameterizedTest @ValueSource(strings={"SIN_TOKEN","PREAUTH","VERSION_ANTERIOR","INACTIVA","INEXISTENTE"})
    void credencialesRechazadasNoEscribenNiLlamanAMp(String caso) throws Exception {
        String token=acceso;
        if(caso.equals("SIN_TOKEN")) token=null;
        if(caso.equals("PREAUTH")) token=jwt.generarTokenPreAuth(cuenta);
        if(caso.equals("VERSION_ANTERIOR")) sql.update("UPDATE usuario SET version_sesion=1 WHERE id_usuario=?",cuenta.getIdUsuario());
        if(caso.equals("INACTIVA")) sql.update("UPDATE usuario SET activo=false WHERE id_usuario=?",cuenta.getIdUsuario());
        if(caso.equals("INEXISTENTE")) { Usuario fantasma=new Usuario(); fantasma.setIdUsuario(UUID.randomUUID()); fantasma.setEmail(cuenta.getEmail()); token=jwt.generarToken(fantasma); }
        var antes=estado(cuenta.getIdUsuario());
        error(eliminar(token,null),401,"NO_AUTENTICADO");
        assertThat(estado(cuenta.getIdUsuario())).isEqualTo(antes);
        verifyNoInteractions(proveedor);
    }

    @ParameterizedTest @ValueSource(strings={"authorized","paused","pending","cancelled"})
    void cancelaLaRenovacionAntesDeDesactivarYConservaPagos(String remoto) throws Exception {
        var s=suscripcion(remoto.equals("pending")?"PENDIENTE":"ACTIVA",remoto,false);
        var antesPagos=sql.queryForList("SELECT * FROM pago WHERE suscripcion_id=?",s.getIdSuscripcion());
        var fin=s.getFechaVencimiento();
        assertThat(eliminar(acceso,null).getResponse().getStatus()).isEqualTo(204);
        comprobarDesactivada();
        assertThat(sql.queryForList("SELECT * FROM pago WHERE suscripcion_id=?",s.getIdSuscripcion())).isEqualTo(antesPagos);
        var actual=suscripciones.findById(s.getIdSuscripcion()).orElseThrow();
        assertThat(actual.getFechaVencimiento()).isEqualTo(fin);
        assertThat(actual.getEstadoMercadopago()).isEqualTo("cancelled");
        if(remoto.equals("cancelled")) verify(proveedor,never()).cancelarPreapproval(any());
        else verify(proveedor).cancelarPreapproval(s.getIdSuscripcionMercadopago());
    }

    @Test void confirmaTodosLosMandatosInclusoUnoReemplazado() throws Exception {
        suscripcion("ACTIVA","authorized",false); suscripcion("CANCELADA","paused",true);
        assertThat(eliminar(acceso,null).getResponse().getStatus()).isEqualTo(204);
        comprobarDesactivada();
        verify(proveedor,times(2)).cancelarPreapproval(anyString());
    }

    @Test void unTimeoutDeConsultaConservaCuentaYSesionesYPermiteReintentar() throws Exception {
        var s=suscripcion("ACTIVA","authorized",false);
        var fallo=new AtomicBoolean(true);
        when(proveedor.consultarPreapproval(s.getIdSuscripcionMercadopago())).thenAnswer(i -> {
            if(fallo.getAndSet(false)) throw new IllegalStateException("Timeout simulado");
            return remotos.get(s.getIdSuscripcionMercadopago());
        });
        var antes=estado(cuenta.getIdUsuario());
        error(eliminar(acceso,null),409,"DESACTIVACION_NO_CONFIRMADA");
        assertThat(estado(cuenta.getIdUsuario())).isEqualTo(antes);
        assertThat(eliminar(acceso,null).getResponse().getStatus()).isEqualTo(204);
        comprobarDesactivada();
    }

    @Test void respuestaPerdidaDelPutSeRecuperaMedianteGet() throws Exception {
        var s=suscripcion("ACTIVA","authorized",false);
        doAnswer(i -> { remotos.put(s.getIdSuscripcionMercadopago(),remoto(s.getIdSuscripcionMercadopago(),"cancelled"));
            throw new IllegalStateException("Respuesta perdida"); }).when(proveedor).cancelarPreapproval(anyString());
        assertThat(eliminar(acceso,null).getResponse().getStatus()).isEqualTo(204);
        comprobarDesactivada();
    }

    @ParameterizedTest @ValueSource(strings={"SIGUE_ACTIVA","IDENTIDAD_AJENA","ID_AUSENTE","PENDIENTE_SIN_ID","ESTADO_DESCONOCIDO"})
    void cancelacionNoConfirmadaDevuelve409SinDesactivar(String caso) throws Exception {
        var s=suscripcion(caso.equals("PENDIENTE_SIN_ID")?"PENDIENTE":"ACTIVA","authorized",false);
        if(caso.equals("ID_AUSENTE")||caso.equals("PENDIENTE_SIN_ID")) {s.setIdSuscripcionMercadopago(null); suscripciones.saveAndFlush(s);}
        if(caso.equals("SIGUE_ACTIVA")) doNothing().when(proveedor).cancelarPreapproval(any());
        if(caso.equals("IDENTIDAD_AJENA")) remotos.put(s.getIdSuscripcionMercadopago(),new PreapprovalConsultado("ajeno",UUID.randomUUID().toString(),"authorized",null,null,null,1,"months"));
        if(caso.equals("ESTADO_DESCONOCIDO")) remotos.put(s.getIdSuscripcionMercadopago(),remoto(s.getIdSuscripcionMercadopago(),"otro"));
        var antes=estado(cuenta.getIdUsuario());
        error(eliminar(acceso,null),409,"DESACTIVACION_NO_CONFIRMADA");
        assertThat(estado(cuenta.getIdUsuario())).isEqualTo(antes);
    }

    @Test void falloLocalPosteriorACancelarSeRecuperaSinRepetirElPutNiLaAuditoria() throws Exception {
        var s=suscripcion("ACTIVA","authorized",false);
        var destino=AopTestUtils.<EventoAuditoriaPendienteService>getUltimateTargetObject(auditoria);
        doAnswer(i -> { i.callRealMethod(); throw new IllegalStateException("Fallo local simulado"); })
                .when(destino).encolar(eq(cuenta.getIdUsuario()),eq("usuario"),eq(TipoAccionAuditoria.DEACTIVATE),any(),any(),any());
        error(eliminar(acceso,null),500,"ERROR_INTERNO");
        assertThat(sql.queryForObject("SELECT activo FROM usuario WHERE id_usuario=?",Boolean.class,cuenta.getIdUsuario())).isTrue();
        assertThat(sql.queryForObject("SELECT version_sesion FROM usuario WHERE id_usuario=?",Long.class,cuenta.getIdUsuario())).isZero();
        assertThat(sql.queryForObject("SELECT count(*) FROM refresh_token WHERE usuario_id=? AND revocado_en IS NULL",Integer.class,cuenta.getIdUsuario())).isEqualTo(2);
        assertThat(remotos.get(s.getIdSuscripcionMercadopago()).estado()).isEqualTo("cancelled");
        doCallRealMethod().when(destino).encolar(eq(cuenta.getIdUsuario()),eq("usuario"),eq(TipoAccionAuditoria.DEACTIVATE),any(),any(),any());
        assertThat(eliminar(acceso,null).getResponse().getStatus()).isEqualTo(204);
        verify(proveedor,times(1)).cancelarPreapproval(s.getIdSuscripcionMercadopago());
        assertThat(sql.queryForObject("SELECT count(*) FROM evento_auditoria_pendiente WHERE actor_id=? AND entidad_afectada='suscripcion'",Integer.class,cuenta.getIdUsuario())).isEqualTo(1);
        comprobarDesactivada();
    }

    @Test void unaSuscripcionCreadaDuranteLaConsultaRemotaImpideElCierreLocal() throws Exception {
        var s=suscripcion("ACTIVA","authorized",false);
        var crear=new AtomicBoolean(true);
        when(proveedor.consultarPreapproval(s.getIdSuscripcionMercadopago())).thenAnswer(i -> {
            if(crear.getAndSet(false)) reservas.reservar(cuenta.getIdUsuario(),"PREMIUM_ANUAL");
            return remotos.get(s.getIdSuscripcionMercadopago());
        });
        error(eliminar(acceso,null),409,"DESACTIVACION_NO_CONFIRMADA");
        assertThat(sql.queryForObject("SELECT activo FROM usuario WHERE id_usuario=?",Boolean.class,cuenta.getIdUsuario())).isTrue();
        assertThat(sql.queryForObject("SELECT count(*) FROM evento_auditoria_pendiente WHERE actor_id=? AND tipo_accion='DEACTIVATE'",Integer.class,cuenta.getIdUsuario())).isZero();
    }

    @Test void unaPeticionQuePasoElFiltroConVersionAnteriorNoDesactivaUnaGeneracionNueva() throws Exception {
        var destino=AopTestUtils.<DesactivacionCuentaPropiaService>getUltimateTargetObject(flujo);
        doAnswer(i -> { sql.update("UPDATE usuario SET version_sesion=1 WHERE id_usuario=?",cuenta.getIdUsuario()); return i.callRealMethod(); })
                .when(destino).desactivar(cuenta.getIdUsuario(),0L);
        error(eliminar(acceso,null),401,"NO_AUTENTICADO");
        assertThat(sql.queryForObject("SELECT activo FROM usuario WHERE id_usuario=?",Boolean.class,cuenta.getIdUsuario())).isTrue();
        verifyNoInteractions(proveedor);
    }

    @Test void noSePuedeAbrirOtraSuscripcionDespuesDeDesactivar() throws Exception {
        assertThat(eliminar(acceso,null).getResponse().getStatus()).isEqualTo(204);
        assertThatThrownBy(() -> reservas.reservar(cuenta.getIdUsuario(),"PREMIUM_MENSUAL"))
                .isInstanceOf(org.springframework.security.authentication.BadCredentialsException.class);
        error(eliminar(acceso,null),401,"NO_AUTENTICADO");
        comprobarDesactivada();
    }

    @Test void unaActualizacionPosteriorDePremiumNoReactivaLaCuentaNiRestauraLaVersionAnterior() {
        var s=suscripcion("ACTIVA","authorized",false);
        sql.update("UPDATE suscripcion SET fecha_vencimiento=? WHERE id_suscripcion=?",java.sql.Timestamp.from(ahora.minusSeconds(60)),s.getIdSuscripcion());
        sql.update("UPDATE usuario SET es_premium=true WHERE id_usuario=?",cuenta.getIdUsuario());
        new org.springframework.transaction.support.TransactionTemplate(transacciones).executeWithoutResult(estado -> {
            var anterior=usuarios.findById(cuenta.getIdUsuario()).orElseThrow();
            assertThat(anterior.isActivo()).isTrue();
            try(var hilos=java.util.concurrent.Executors.newSingleThreadExecutor()) {
                try { hilos.submit(() -> flujo.desactivar(cuenta.getIdUsuario(),0L)).get(10,java.util.concurrent.TimeUnit.SECONDS); }
                catch(Exception ex) { throw new AssertionError(ex); }
            }
            // El vencimiento conserva en JPA la cuenta leída antes de la desactivación.
            vencimientos.vencer(cuenta.getIdUsuario());
        });
        assertThat(sql.queryForObject("SELECT activo FROM usuario WHERE id_usuario=?",Boolean.class,cuenta.getIdUsuario())).isFalse();
        assertThat(sql.queryForObject("SELECT version_sesion FROM usuario WHERE id_usuario=?",Long.class,cuenta.getIdUsuario())).isEqualTo(1L);
        assertThat(sql.queryForObject("SELECT es_premium FROM usuario WHERE id_usuario=?",Boolean.class,cuenta.getIdUsuario())).isFalse();
    }

    @Test void laSuscripcionDeOtraCuentaNoSeConsultaNiCancela() throws Exception {
        var ajena=suscripcion("ACTIVA","authorized",false);
        ajena.setUsuario(otra); suscripciones.saveAndFlush(ajena);
        var antes=suscripciones.findById(ajena.getIdSuscripcion()).orElseThrow().getEstadoMercadopago();
        assertThat(eliminar(acceso,null).getResponse().getStatus()).isEqualTo(204);
        assertThat(suscripciones.findById(ajena.getIdSuscripcion()).orElseThrow().getEstadoMercadopago()).isEqualTo(antes);
        verifyNoInteractions(proveedor);
        comprobarDesactivada();
    }

    @Test void cancelacionesParcialesSeCompletanAlReintentarSinDuplicar() throws Exception {
        var a=suscripcion("ACTIVA","authorized",false);
        var b=suscripcion("ACTIVA","authorized",false);
        var orden=java.util.stream.Stream.of(a,b).sorted(java.util.Comparator.comparing(s -> s.getIdSuscripcion().toString())).toList();
        var segunda=orden.get(1); var fallo=new AtomicBoolean(true);
        when(proveedor.consultarPreapproval(segunda.getIdSuscripcionMercadopago())).thenAnswer(i -> {
            if(fallo.getAndSet(false)) throw new IllegalStateException("Falla de un mandato");
            return remotos.get(segunda.getIdSuscripcionMercadopago());
        });
        error(eliminar(acceso,null),409,"DESACTIVACION_NO_CONFIRMADA");
        assertThat(sql.queryForObject("SELECT activo FROM usuario WHERE id_usuario=?",Boolean.class,cuenta.getIdUsuario())).isTrue();
        assertThat(suscripciones.findById(orden.getFirst().getIdSuscripcion()).orElseThrow().getEstadoMercadopago()).isEqualTo("cancelled");
        assertThat(eliminar(acceso,null).getResponse().getStatus()).isEqualTo(204);
        verify(proveedor,times(1)).cancelarPreapproval(a.getIdSuscripcionMercadopago());
        verify(proveedor,times(1)).cancelarPreapproval(b.getIdSuscripcionMercadopago());
        comprobarDesactivada();
    }

    @Test void falloAlPersistirCancelacionRemotaNoDesactivaYElReintentoRecupera() throws Exception {
        var s=suscripcion("ACTIVA","authorized",false);
        var destino=AopTestUtils.<EventoAuditoriaPendienteService>getUltimateTargetObject(auditoria);
        doAnswer(i -> {i.callRealMethod();throw new IllegalStateException("Fallo del cierre de cancelación");})
                .when(destino).encolar(eq(cuenta.getIdUsuario()),eq("suscripcion"),any(),any(),any(),any());
        var antes=estado(cuenta.getIdUsuario());
        error(eliminar(acceso,null),409,"DESACTIVACION_NO_CONFIRMADA");
        assertThat(estado(cuenta.getIdUsuario())).isEqualTo(antes);
        assertThat(suscripciones.findById(s.getIdSuscripcion()).orElseThrow().getEstadoMercadopago()).isEqualTo("authorized");
        assertThat(remotos.get(s.getIdSuscripcionMercadopago()).estado()).isEqualTo("cancelled");
        doCallRealMethod().when(destino).encolar(eq(cuenta.getIdUsuario()),eq("suscripcion"),any(),any(),any(),any());
        assertThat(eliminar(acceso,null).getResponse().getStatus()).isEqualTo(204);
        verify(proveedor,times(1)).cancelarPreapproval(s.getIdSuscripcionMercadopago());
        comprobarDesactivada();
    }

    private Usuario usuario() { var u=new Usuario();u.setNombre("QA desactivación HTTP");u.setEmail("baja-"+UUID.randomUUID()+"@example.test");u.setPasswordHash("hash-ficticio");return usuarios.saveAndFlush(u); }
    private Suscripcion suscripcion(String estado,String remoto,boolean reemplazada) {
        var s=new Suscripcion();s.setUsuario(cuenta);s.setTipoPlan("PREMIUM_MENSUAL");s.setEstadoCatalogo(estados.findByEntidadAndNombre("SUSCRIPCION",estado).orElseThrow());
        s.setIdSuscripcionMercadopago("mp-prueba-"+UUID.randomUUID());s.setEstadoMercadopago(remoto);s.setReemplazada(reemplazada);s.setFechaVencimiento(ahora.plusSeconds(86400));
        s=suscripciones.saveAndFlush(s);referencias.put(s.getIdSuscripcionMercadopago(),s.getIdSuscripcion());remotos.put(s.getIdSuscripcionMercadopago(),remoto(s.getIdSuscripcionMercadopago(),remoto));
        if(!estado.equals("PENDIENTE")) { sql.update("UPDATE usuario SET es_premium=true WHERE id_usuario=?",cuenta.getIdUsuario()); var p=new Pago();p.setSuscripcion(s);p.setMonto(new BigDecimal("4000"));p.setFechaPago(ahora);p.setEstadoCatalogo(estados.findByEntidadAndNombre("PAGO","APROBADO").orElseThrow());pagos.saveAndFlush(p); }
        return s;
    }
    private PreapprovalConsultado remoto(String id,String estado) {return new PreapprovalConsultado(id,referencias.get(id).toString(),estado,null,new BigDecimal("4000"),"ARS",1,"months",null,ahora);}
    private MvcResult eliminar(String token,String cuerpo) throws Exception { var r=delete("/usuario/me").servletPath("/usuario/me");if(token!=null)r.header("Authorization","Bearer "+token);if(cuerpo!=null)r.contentType("application/json").content(cuerpo);return mvc.perform(r).andReturn(); }
    private void error(MvcResult r,int estado,String codigo) throws Exception { assertThat(r.getResponse().getStatus()).isEqualTo(estado); var e=json.readTree(r.getResponse().getContentAsString());assertThat(e.path("codigo").asText()).isEqualTo(codigo);assertThat(e.path("mensaje").asText()).isNotBlank();assertThat(e.path("timestamp").asText()).isNotBlank(); }
    private void comprobarDesactivada() { assertThat(sql.queryForObject("SELECT activo FROM usuario WHERE id_usuario=?",Boolean.class,cuenta.getIdUsuario())).isFalse();assertThat(sql.queryForObject("SELECT version_sesion FROM usuario WHERE id_usuario=?",Long.class,cuenta.getIdUsuario())).isEqualTo(1L);assertThat(sql.queryForObject("SELECT count(*) FROM refresh_token WHERE usuario_id=? AND revocado_en IS NULL",Integer.class,cuenta.getIdUsuario())).isZero();assertThat(sql.queryForObject("SELECT count(*) FROM evento_auditoria_pendiente WHERE actor_id=? AND tipo_accion='DEACTIVATE'",Integer.class,cuenta.getIdUsuario())).isEqualTo(1); }
    private Map<String,Object> estado(UUID id) {return Map.of("cuenta",sql.queryForMap("SELECT * FROM usuario WHERE id_usuario=?",id),"tokens",sql.queryForList("SELECT * FROM refresh_token WHERE usuario_id=? ORDER BY id_refresh_token",id),"codigos",sql.queryForList("SELECT * FROM codigo_verificacion WHERE usuario_id=? ORDER BY id_codigo",id),"auditoria",sql.queryForList("SELECT * FROM evento_auditoria_pendiente WHERE actor_id=? ORDER BY id_evento",id));}
}
