package com.MisMascotas.backend.Service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import com.MisMascotas.backend.Entity.CodigoVerificacion;
import com.MisMascotas.backend.Entity.EventoClinico;
import com.MisMascotas.backend.Entity.Mascota;
import com.MisMascotas.backend.Entity.TipoAccionAuditoria;
import com.MisMascotas.backend.Entity.Usuario;
import com.MisMascotas.backend.Repository.CodigoVerificacionRepository;
import com.MisMascotas.backend.Repository.EventoAuditoriaPendienteRepository;
import com.MisMascotas.backend.Repository.EventoClinicoRepository;
import com.MisMascotas.backend.Repository.MascotaRepository;
import com.MisMascotas.backend.Repository.RefreshTokenRepository;
import com.MisMascotas.backend.Repository.UsuarioRepository;
import tools.jackson.databind.json.JsonMapper;

/** Transacciones y auditoría reales en una base PostgreSQL descartable, sin modificar QA. */
@SpringBootTest
@ActiveProfiles("ci")
@Testcontainers
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class DesactivacionCuentaPostgresIT {
    @Container
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17.6")
            .withDatabaseName("desactivacion_cuenta").withUsername("qa_ci").withPassword("clave-ficticia-exclusiva-ci");

    @DynamicPropertySource
    static void configurarBase(DynamicPropertyRegistry propiedades) {
        propiedades.add("spring.datasource.url", postgres::getJdbcUrl);
        propiedades.add("spring.datasource.username", postgres::getUsername);
        propiedades.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired DesactivacionCuentaService desactivacion;
    @Autowired RefreshTokenService sesiones;
    @Autowired UsuarioRepository usuarios;
    @Autowired MascotaRepository mascotas;
    @Autowired EventoClinicoRepository eventosClinicos;
    @Autowired EventoAuditoriaPendienteRepository eventos;
    @Autowired ProcesadorEventoAuditoriaService procesador;
    @Autowired PlatformTransactionManager transacciones;
    @Autowired JdbcTemplate sql;
    @Autowired JsonMapper json;
    @MockitoSpyBean RefreshTokenRepository refresh;
    @MockitoSpyBean CodigoVerificacionRepository codigos;
    @MockitoSpyBean EventoAuditoriaPendienteService auditoria;
    @MockitoBean EmailService correo;
    @MockitoBean Clock reloj;
    Usuario cuenta, otra;
    UUID pendiente, historico;
    Instant ahora;
    final List<UUID> tokens = new ArrayList<>();

    @BeforeEach
    void preparar() {
        tokens.clear();
        ahora = Instant.now().truncatedTo(ChronoUnit.MICROS);
        when(reloj.instant()).thenReturn(ahora);
        cuenta = usuario("Propietario de la desactivación");
        cuenta.setVersionSesion(7L);
        cuenta = usuarios.saveAndFlush(cuenta);
        otra = usuario("Cuenta que debe conservarse");
        for (int i=0; i<5; i++) tokens.add(sesiones.emitirParaUsuario(cuenta).entidad().getIdRefreshToken());
        sesiones.emitirParaUsuario(otra); sesiones.emitirParaUsuario(otra);
        sql.update("UPDATE refresh_token SET revocado_en=? WHERE id_refresh_token=?", java.sql.Timestamp.from(ahora.minusSeconds(60)), tokens.get(0));
        sql.update("UPDATE refresh_token SET expira_en=? WHERE id_refresh_token=?", java.sql.Timestamp.from(ahora.minusSeconds(1)), tokens.get(1));
        historico = codigos.saveAndFlush(CodigoVerificacion.builder().usuario(cuenta).codigo("654321")
                .creadoEn(ahora.minusSeconds(300)).expiraEn(ahora.plusSeconds(300)).usado(true)
                .intentosVerificacion(1).verificadoEn(ahora.minusSeconds(200)).build()).getIdCodigo();
        pendiente = codigoPendiente(cuenta).getIdCodigo();
        codigoPendiente(otra);
        Mascota mascota = new Mascota();
        mascota.setPropietario(cuenta); mascota.setNombre("Luna"); mascota.setEspecie("Gato");
        mascota = mascotas.saveAndFlush(mascota);
        EventoClinico evento = new EventoClinico();
        evento.setMascota(mascota); evento.setRegistradoPor(cuenta); evento.setTipo("PESO");
        evento.setValorPeso(new BigDecimal("4.50")); evento.setFecha(ahora.minusSeconds(86400));
        eventosClinicos.saveAndFlush(evento);
        ahora = Instant.now().truncatedTo(ChronoUnit.MICROS);
        when(reloj.instant()).thenReturn(ahora);
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void desactivarRevocaSoloLaCuentaElegidaYConservaSuHistorial(boolean premium) {
        sql.update("UPDATE usuario SET es_premium=? WHERE id_usuario=?", premium, cuenta.getIdUsuario());
        var anterior = usuarioSql(cuenta.getIdUsuario());
        var ajenos = estadoCompleto(otra.getIdUsuario());
        var historicoAntes = codigoSql(historico);
        var refreshAnterior = sql.queryForMap("SELECT * FROM refresh_token WHERE id_refresh_token=?", tokens.get(0));
        var datos = datosConservados();

        desactivacion.desactivar(cuenta.getIdUsuario(), 7L);

        assertThat(usuarioSql(cuenta.getIdUsuario())).containsEntry("activo", false).containsEntry("version_sesion", 8L);
        var esperada = new java.util.HashMap<>(anterior);
        esperada.put("activo", false); esperada.put("version_sesion", 8L);
        assertThat(usuarioSql(cuenta.getIdUsuario())).isEqualTo(esperada);
        assertThat(sql.queryForObject("SELECT count(*) FROM refresh_token WHERE usuario_id=? AND revocado_en IS NULL",
                Integer.class, cuenta.getIdUsuario())).isZero();
        assertThat(sql.queryForObject("SELECT count(*) FROM refresh_token WHERE usuario_id=?", Integer.class, cuenta.getIdUsuario())).isEqualTo(5);
        assertThat(sql.queryForMap("SELECT * FROM refresh_token WHERE id_refresh_token=?", tokens.get(0))).isEqualTo(refreshAnterior);
        assertThat(codigoSql(pendiente)).containsEntry("usado", true).containsEntry("verificado_en", null).containsEntry("intentos_verificacion", 2);
        assertThat(codigoSql(historico)).isEqualTo(historicoAntes);
        assertThat(datosConservados()).isEqualTo(datos);
        assertThat(estadoCompleto(otra.getIdUsuario())).isEqualTo(ajenos);
        assertThat(cantidadAuditorias()).isEqualTo(1);
        verifyNoInteractions(correo);
    }

    @Test
    void auditoriaSeConfirmaConLaCuentaYSeProcesaUnaSolaVezSinSecretos() throws Exception {
        desactivacion.desactivar(cuenta.getIdUsuario(), 7L);
        var evento = eventos.findByIdEntidadOrderByFechaEvento(cuenta.getIdUsuario()).getFirst();
        assertThat(evento.getActor().getIdUsuario()).isEqualTo(cuenta.getIdUsuario());
        assertThat(evento.getTipoAccion()).isEqualTo(TipoAccionAuditoria.DEACTIVATE);
        assertThat(evento.getEntidadAfectada()).isEqualTo("usuario");
        assertThat(evento.getFechaEvento()).isNotNull();
        assertThat(json.readTree(evento.getValorAnterior())).isEqualTo(json.readTree("{\"activo\":true,\"versionSesion\":7}"));
        assertThat(json.readTree(evento.getValorNuevo())).isEqualTo(json.readTree("{\"activo\":false,\"versionSesion\":8}"));
        assertThat(evento.getValorAnterior()+evento.getValorNuevo()).doesNotContain("123456", "654321", "password", "token");
        assertThat(procesador.procesar(evento.getIdEvento())).isEqualTo(ProcesadorEventoAuditoriaService.ResultadoProcesamiento.PROCESADO);
        assertThat(procesador.procesar(evento.getIdEvento())).isEqualTo(ProcesadorEventoAuditoriaService.ResultadoProcesamiento.OMITIDO);
        assertThat(sql.queryForObject("SELECT count(*) FROM log_auditoria WHERE evento_pendiente_id=?", Integer.class, evento.getIdEvento())).isEqualTo(1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"REFRESH", "CODIGOS", "AUDITORIA"})
    void falloEnCualquierPasoRevierteCuentaTokensCodigosYAuditoria(String paso) {
        var antes = estadoCompleto(cuenta.getIdUsuario());
        var ajenos = estadoCompleto(otra.getIdUsuario());
        if (paso.equals("REFRESH")) {
            doAnswer(invocacion -> {
                assertThat(usuarioSql(cuenta.getIdUsuario())).containsEntry("activo", false).containsEntry("version_sesion", 8L);
                throw new IllegalStateException("Fallo simulado de REFRESH");
            }).when(refresh).revocarActivosPorUsuario(eq(cuenta.getIdUsuario()), any());
        } else if (paso.equals("CODIGOS")) {
            doAnswer(invocacion -> {
                assertThat(sql.queryForObject("SELECT count(*) FROM refresh_token WHERE usuario_id=? AND revocado_en IS NULL",
                        Integer.class, cuenta.getIdUsuario())).isZero();
                throw new IllegalStateException("Fallo simulado de CODIGOS");
            }).when(codigos).invalidarDisponibles(cuenta.getIdUsuario());
        } else {
            doAnswer(invocacion -> {
                invocacion.callRealMethod();
                eventos.flush();
                assertThat(cantidadAuditorias()).isEqualTo(1);
                assertThat(codigoSql(pendiente)).containsEntry("usado", true);
                throw new IllegalStateException("Fallo simulado de AUDITORIA");
            }).when(org.springframework.test.util.AopTestUtils.<EventoAuditoriaPendienteService>getUltimateTargetObject(auditoria)).encolar(eq(cuenta.getIdUsuario()), eq("usuario"), eq(TipoAccionAuditoria.DEACTIVATE),
                    eq(cuenta.getIdUsuario()), any(), any());
        }
        assertThatThrownBy(() -> desactivacion.desactivar(cuenta.getIdUsuario(), 7L))
                .isInstanceOf(IllegalStateException.class).hasMessage("Fallo simulado de " + paso);
        assertThat(estadoCompleto(cuenta.getIdUsuario())).isEqualTo(antes);
        assertThat(estadoCompleto(otra.getIdUsuario())).isEqualTo(ajenos);
        assertThat(cantidadAuditorias()).isZero();
    }

    @Test
    void falloDeBaseAlConfirmarLaAuditoriaTambienRevierteTodaLaDesactivacion() {
        var antes = estadoCompleto(cuenta.getIdUsuario());
        sql.execute("ALTER TABLE evento_auditoria_pendiente ADD CONSTRAINT qa_rechazar_deactivate CHECK (tipo_accion <> 'DEACTIVATE') NOT VALID");
        try {
            assertThatThrownBy(() -> desactivacion.desactivar(cuenta.getIdUsuario(), 7L))
                    .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        } finally {
            sql.execute("ALTER TABLE evento_auditoria_pendiente DROP CONSTRAINT qa_rechazar_deactivate");
        }
        assertThat(estadoCompleto(cuenta.getIdUsuario())).isEqualTo(antes);
        assertThat(cantidadAuditorias()).isZero();
    }

    @ParameterizedTest
    @ValueSource(strings = {"INACTIVA", "VERSION_ANTERIOR", "INEXISTENTE"})
    void cuentaNoDisponibleOVersionAnteriorNoProducenEscrituras(String caso) {
        UUID id = cuenta.getIdUsuario();
        if (caso.equals("INACTIVA")) sql.update("UPDATE usuario SET activo=false WHERE id_usuario=?", id);
        if (caso.equals("VERSION_ANTERIOR")) sql.update("UPDATE usuario SET version_sesion=8 WHERE id_usuario=?", id);
        var antes = estadoCompleto(id);
        UUID objetivo = caso.equals("INEXISTENTE") ? UUID.randomUUID() : id;
        assertThatThrownBy(() -> desactivacion.desactivar(objetivo, 7L)).isInstanceOf(BadCredentialsException.class);
        assertThat(estadoCompleto(id)).isEqualTo(antes);
        assertThat(cantidadAuditorias()).isZero();
    }

    @Test
    void repetirLaOperacionNoIncrementaOtraVezNiDuplicaAuditoria() {
        desactivacion.desactivar(cuenta.getIdUsuario(), 7L);
        var antes = estadoCompleto(cuenta.getIdUsuario());
        assertThatThrownBy(() -> desactivacion.desactivar(cuenta.getIdUsuario(), 7L)).isInstanceOf(BadCredentialsException.class);
        assertThat(estadoCompleto(cuenta.getIdUsuario())).isEqualTo(antes);
        assertThat(cantidadAuditorias()).isEqualTo(1);
    }

    @Test
    void unaVersionAlMaximoNoSeDesbordaNiDejaCambiosParciales() {
        sql.update("UPDATE usuario SET version_sesion=? WHERE id_usuario=?", Long.MAX_VALUE, cuenta.getIdUsuario());
        var antes = estadoCompleto(cuenta.getIdUsuario());
        assertThatThrownBy(() -> desactivacion.desactivar(cuenta.getIdUsuario(), Long.MAX_VALUE)).isInstanceOf(ArithmeticException.class);
        assertThat(estadoCompleto(cuenta.getIdUsuario())).isEqualTo(antes);
    }

    @Test
    void unaCopiaJpaAnteriorNoSobrescribeLosOtrosDatosDeLaCuenta() {
        new TransactionTemplate(transacciones).executeWithoutResult(estado -> {
            var anterior = usuarios.findById(cuenta.getIdUsuario()).orElseThrow();
            sql.update("UPDATE usuario SET es_premium=true, nombre='Cambio concurrente conservado' WHERE id_usuario=?", cuenta.getIdUsuario());
            desactivacion.desactivar(cuenta.getIdUsuario(), 7L);
            assertThat(anterior.isActivo()).isFalse();
            assertThat(anterior.getVersionSesion()).isEqualTo(8L);
            assertThat(anterior.isEsPremium()).isTrue();
        });
        assertThat(usuarioSql(cuenta.getIdUsuario())).containsEntry("nombre", "Cambio concurrente conservado").containsEntry("es_premium", true);
    }

    @Test
    void invalidaTambienElCodigoPendienteVencidoSinMarcarExito() {
        sql.update("UPDATE codigo_verificacion SET expira_en=? WHERE id_codigo=?", java.sql.Timestamp.from(ahora.minusSeconds(1)), pendiente);
        desactivacion.desactivar(cuenta.getIdUsuario(), 7L);
        assertThat(codigoSql(pendiente)).containsEntry("usado", true).containsEntry("verificado_en", null);
    }

    @Test
    void unaCuentaSinSesionesNiCodigosTambienSePuedeDesactivar() {
        var nueva = usuario("Sin sesiones previas");
        desactivacion.desactivar(nueva.getIdUsuario(), 0L);
        assertThat(usuarioSql(nueva.getIdUsuario())).containsEntry("activo", false).containsEntry("version_sesion", 1L);
        assertThat(eventos.findByIdEntidadOrderByFechaEvento(nueva.getIdUsuario())).hasSize(1);
    }

    private Usuario usuario(String nombre) {
        Usuario resultado = new Usuario();
        resultado.setNombre(nombre); resultado.setEmail("desactivar-"+UUID.randomUUID()+"@example.test");
        resultado.setPasswordHash("hash-ficticio-para-desactivacion"); resultado.setActivo(true);
        return usuarios.saveAndFlush(resultado);
    }

    private CodigoVerificacion codigoPendiente(Usuario propietario) {
        return codigos.saveAndFlush(CodigoVerificacion.builder().usuario(propietario).codigo("123456")
                .creadoEn(ahora.minusSeconds(60)).expiraEn(ahora.plusSeconds(600)).usado(false).intentosVerificacion(2).build());
    }

    private Map<String,Object> usuarioSql(UUID id) { return sql.queryForMap("SELECT * FROM usuario WHERE id_usuario=?", id); }
    private Map<String,Object> codigoSql(UUID id) { return sql.queryForMap("SELECT * FROM codigo_verificacion WHERE id_codigo=?", id); }
    private int cantidadAuditorias() { return eventos.findByIdEntidadOrderByFechaEvento(cuenta.getIdUsuario()).size(); }

    private Map<String,Object> datosConservados() {
        return Map.of("mascotas",sql.queryForList("SELECT * FROM mascota WHERE propietario_id=? ORDER BY id_mascota",cuenta.getIdUsuario()),
                "clinicos",sql.queryForList("SELECT * FROM evento_clinico WHERE registrado_por_id=? ORDER BY id_evento",cuenta.getIdUsuario()));
    }

    private Map<String,Object> estadoCompleto(UUID id) {
        return Map.of("cuenta",usuarioSql(id),
                "refresh",sql.queryForList("SELECT * FROM refresh_token WHERE usuario_id=? ORDER BY id_refresh_token",id),
                "codigos",sql.queryForList("SELECT * FROM codigo_verificacion WHERE usuario_id=? ORDER BY id_codigo",id),
                "auditoria",sql.queryForList("SELECT * FROM evento_auditoria_pendiente WHERE id_entidad=? ORDER BY id_evento",id),
                "logs",sql.queryForList("SELECT * FROM log_auditoria WHERE id_entidad=? ORDER BY id_log",id));
    }
}
