package com.MisMascotas.backend.Service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import com.MisMascotas.backend.Entity.*;
import com.MisMascotas.backend.Exportacion.GeneradorHistorialPdf;
import com.MisMascotas.backend.Integration.MercadoPagoGateway;
import com.MisMascotas.backend.Repository.*;
import com.MisMascotas.backend.Security.JwtService;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("ci")
@EnabledIfEnvironmentVariable(named = "RUN_POSTGRES_CUIDADO_IT", matches = "true")
class ExportacionPdfPostgresIT {
    @Autowired MockMvc mvc;
    @Autowired UsuarioRepository usuarios;
    @Autowired MascotaRepository mascotas;
    @Autowired EventoClinicoRepository eventos;
    @Autowired AccesoCompartidoRepository accesos;
    @Autowired ProcesadorEventoAuditoriaService procesador;
    @Autowired JwtService jwt;
    @Autowired JdbcTemplate sql;
    @MockitoBean Clock reloj;
    @MockitoBean EmailService correo;
    @MockitoBean MercadoPagoGateway proveedor;
    @MockitoSpyBean GeneradorHistorialPdf generador;
    final Instant ahora = Instant.parse("2026-11-28T02:30:00Z");
    final List<UUID> cuentas = new ArrayList<>();
    Usuario propietario, familia, cuidador, ajeno;
    Mascota mascota, vacia, otra;
    EventoClinico vacuna, medicacion, consulta, peso, eliminado;

    @BeforeEach void preparar() {
        when(reloj.instant()).thenReturn(ahora);
        propietario = usuario(); familia = usuario(); cuidador = usuario(); ajeno = usuario();
        mascota = mascota(propietario); vacia = mascota(propietario); otra = mascota(ajeno);
        accesos.saveAndFlush(AccesoCompartido.builder().propietario(propietario).invitado(familia).perfil(PerfilCompartido.Familia).build());
        accesos.saveAndFlush(AccesoCompartido.builder().propietario(propietario).invitado(cuidador).perfil(PerfilCompartido.Cuidador).build());
        vacuna = evento("VACUNA", "2024-01-01T15:00:00Z", "Vacuna única");
        medicacion = evento("MEDICACION", "2024-02-01T15:00:00Z", "Antibiótico");
        consulta = evento("CONSULTA_VETERINARIA", "2024-03-01T15:00:00Z", "Consulta de control");
        peso = evento("PESO", "2024-03-01T15:00:00Z", "Control de peso");
        eliminado = evento("VACUNA", "2024-04-01T15:00:00Z", "NO_EXPORTAR_EVENTO_ELIMINADO");
        eliminado.setFechaEliminacion(ahora); eventos.saveAndFlush(eliminado);
        var ajenoEvento = new EventoClinico();
        ajenoEvento.setMascota(otra); ajenoEvento.setRegistradoPor(ajeno); ajenoEvento.setTipo("VACUNA");
        ajenoEvento.setNombre("NO_EXPORTAR_OTRA_MASCOTA"); ajenoEvento.setFecha(ahora);
        eventos.saveAndFlush(ajenoEvento);
    }

    @AfterEach void limpiar() {
        for (UUID id : cuentas) {
            sql.update("DELETE FROM log_auditoria WHERE actor_id=?", id);
            sql.update("DELETE FROM evento_auditoria_pendiente WHERE actor_id=?", id);
            sql.update("DELETE FROM acceso_compartido WHERE propietario_id=? OR invitado_id=?", id,id);
            sql.update("DELETE FROM evento_clinico WHERE mascota_id IN (SELECT id_mascota FROM mascota WHERE propietario_id=?)",id);
            sql.update("DELETE FROM mascota WHERE propietario_id=?",id);
        }
        for (UUID id : cuentas) usuarios.deleteById(id);
        verifyNoInteractions(correo,proveedor);
    }

    @ParameterizedTest @ValueSource(strings={"Propietario","Familia","Cuidador"})
    void perfilesFreeExportanElHistorialCompletoSinFotoNiDatosDeUsuarios(String perfil) throws Exception {
        var actor = perfil.equals("Propietario") ? propietario : perfil.equals("Familia") ? familia : cuidador;
        var antes = estadoClinico();
        var r = pedir(actor, ruta(mascota),200);
        assertThat(r.getResponse().getContentType()).isEqualTo("application/pdf");
        assertThat(r.getResponse().getHeader("Content-Disposition")).isEqualTo(
                "attachment; filename=\"historial-clinico-"+mascota.getIdMascota()+".pdf\"");
        assertThat(r.getResponse().getHeader("Cache-Control")).contains("no-store");
        var bytes=r.getResponse().getContentAsByteArray();
        assertThat(r.getResponse().getHeader("Content-Length")).isEqualTo(String.valueOf(bytes.length));
        try(var pdf=Loader.loadPDF(bytes)) {
            var texto=new PDFTextStripper().getText(pdf);
            assertThat(texto).contains("Generado: 27/11/2026", "MisMascotas App", "Vacuna única", "Antibiótico", "2 ml", "Control respiratorio",
                    "Diagnóstico clínico", "12.30 kg", "Observaciones con tildes");
            assertThat(texto).containsOnlyOnce("Vacuna única").doesNotContain("NO_EXPORTAR", "null", "23:30");
            for (var u:List.of(propietario,familia,cuidador,ajeno))
                assertThat(texto).doesNotContain(u.getNombre(),u.getEmail(),u.getIdUsuario().toString());
            assertThat(texto.indexOf("Antibiótico")).isLessThan(texto.indexOf("Vacuna única"));
            var empate=List.of(consulta,peso).stream().sorted(Comparator.comparing(e->e.getIdEvento().toString())).toList();
            assertThat(texto.indexOf(empate.get(0).getNombre())).isLessThan(texto.indexOf(empate.get(1).getNombre()));
            for (var pagina:pdf.getPages()) assertThat(pagina.getResources().getXObjectNames()).isEmpty();
            assertThat(pdf.getDocumentInformation().getAuthor()).isNull();
        }
        assertThat(estadoClinico()).isEqualTo(antes);
        var pendiente=sql.queryForMap("SELECT * FROM evento_auditoria_pendiente WHERE actor_id=? AND tipo_accion='EXPORT'",actor.getIdUsuario());
        assertThat(pendiente.get("id_entidad")).isEqualTo(mascota.getIdMascota());
        assertThat(pendiente.get("entidad_afectada")).isEqualTo("historial_clinico");
        var metadata=JsonMapper.builder().build().readTree((String)pendiente.get("valor_nuevo"));
        assertThat(metadata.size()).isEqualTo(2);
        assertThat(metadata.get("cantidadEventos").asInt()).isEqualTo(4);
        assertThat(metadata.get("generadoEn").asText()).isEqualTo(ahora.toString());
    }

    @Test void premiumYRepeticionesNoAgreganCuposNiCopiasDelDocumento() throws Exception {
        propietario.setEsPremium(true); usuarios.saveAndFlush(propietario);
        for(int i=0;i<4;i++) pedir(propietario,ruta(mascota),200);
        propietario.setEsPremium(false); usuarios.saveAndFlush(propietario);
        pedir(propietario,ruta(mascota),200);
        assertThat(cantidadAuditorias()).isEqualTo(5);
        assertThat(eventos.findByMascotaIdOrderByFechaDesc(mascota.getIdMascota())).hasSize(4);
    }

    @Test void rechazaSesionAusenteAccesoAjenoRecursoEliminadoEIdInvalidoSinAuditar() throws Exception {
        assertThat(mvc.perform(get(ruta(mascota))).andReturn().getResponse().getStatus()).isEqualTo(401);
        pedir(ajeno,ruta(mascota),403);
        pedir(propietario,"/mascotas/no-uuid/historial-clinico/pdf",400);
        pedir(propietario,"/mascotas/"+UUID.randomUUID()+"/historial-clinico/pdf",404);
        mascota.setFechaEliminacion(ahora); mascotas.saveAndFlush(mascota);
        pedir(propietario,ruta(mascota),404);
        assertThat(cantidadAuditorias()).isZero();
    }

    @Test void vacioIncluyeSoloEliminadosYNoDevuelvePdfNiAuditoria() throws Exception {
        var r=pedir(propietario,ruta(vacia),409);
        assertThat(r.getResponse().getContentAsString()).contains("HISTORIAL_SIN_REGISTROS");
        for(var e:List.of(vacuna,medicacion,consulta,peso)) {e.setFechaEliminacion(ahora);eventos.saveAndFlush(e);}
        pedir(propietario,ruta(mascota),409);
        assertThat(cantidadAuditorias()).isZero();
    }

    @Test void revocacionSeAplicaConElMismoJwt() throws Exception {
        var token=jwt.generarToken(cuidador);
        assertThat(mvc.perform(get(ruta(mascota)).header("Authorization","Bearer "+token)).andReturn().getResponse().getStatus()).isEqualTo(200);
        var vinculo=accesos.findByPropietario_IdUsuarioAndInvitado_IdUsuarioAndActivoTrue(propietario.getIdUsuario(),cuidador.getIdUsuario()).orElseThrow();
        vinculo.setActivo(false);accesos.saveAndFlush(vinculo);
        assertThat(mvc.perform(get(ruta(mascota)).header("Authorization","Bearer "+token)).andReturn().getResponse().getStatus()).isEqualTo(403);
        assertThat(cantidadAuditorias()).isEqualTo(1);
    }

    @Test void errorDeGeneracionNoEntregaPdfNiRegistraExito() throws Exception {
        doThrow(new IllegalStateException("Fallo simulado")).when(generador).generar(any());
        pedir(propietario,ruta(mascota),500);
        assertThat(cantidadAuditorias()).isZero();
    }

    @Test void colaSeProcesaUnaSolaVezYReintentaSiFallaElLog() throws Exception {
        pedir(familia,ruta(mascota),200);
        var id=sql.queryForObject("SELECT id_evento FROM evento_auditoria_pendiente WHERE tipo_accion='EXPORT' AND actor_id=?",UUID.class,familia.getIdUsuario());
        sql.execute("ALTER TABLE log_auditoria ADD CONSTRAINT qa_falla_log_pdf CHECK(tipo_accion <> 'EXPORT') NOT VALID");
        try { assertThatThrownBy(()->procesador.procesar(id)).isInstanceOf(RuntimeException.class); procesador.registrarFallo(id,new IllegalStateException("Simulado")); }
        finally {sql.execute("ALTER TABLE log_auditoria DROP CONSTRAINT qa_falla_log_pdf");}
        procesador.procesar(id);procesador.procesar(id);
        assertThat(sql.queryForObject("SELECT count(*) FROM log_auditoria WHERE evento_pendiente_id=?",Long.class,id)).isEqualTo(1);
        // Cuenta el fallo y el procesamiento exitoso. Reprocesar el mismo ID no suma otro intento.
        assertThat(sql.queryForObject("SELECT intentos_procesamiento FROM evento_auditoria_pendiente WHERE id_evento=?",Integer.class,id)).isEqualTo(2);
    }

    @Test void fallaAlEncolarNoImpideDescargarYNoFingeUnRegistroPersistido() throws Exception {
        sql.execute("ALTER TABLE evento_auditoria_pendiente ADD CONSTRAINT qa_falla_cola_pdf CHECK(tipo_accion <> 'EXPORT') NOT VALID");
        try { pedir(propietario,ruta(mascota),200); assertThat(cantidadAuditorias()).isZero(); }
        finally {sql.execute("ALTER TABLE evento_auditoria_pendiente DROP CONSTRAINT qa_falla_cola_pdf");}
    }

    @Test void cabeceraDeDescargaEsVisibleParaElFrontWeb() throws Exception {
        var r=mvc.perform(get(ruta(mascota)).with(user(propietario.getEmail())).header("Origin","http://localhost:5173")).andReturn().getResponse();
        assertThat(r.getStatus()).isEqualTo(200);
        assertThat(r.getHeader("Access-Control-Expose-Headers")).contains("Content-Disposition");
    }

    private long cantidadAuditorias() {
        return sql.queryForObject("SELECT count(*) FROM evento_auditoria_pendiente WHERE actor_id IN (?,?,?,?) AND tipo_accion='EXPORT'",
                Long.class,propietario.getIdUsuario(),familia.getIdUsuario(),cuidador.getIdUsuario(),ajeno.getIdUsuario());
    }
    private String estadoClinico() {
        return sql.queryForObject("""
                SELECT jsonb_build_object('mascota',to_jsonb(m),'eventos',(SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id_evento)
                FROM evento_clinico e WHERE e.mascota_id=m.id_mascota))::text FROM mascota m WHERE m.id_mascota=?
                """,String.class,mascota.getIdMascota());
    }
    private MvcResult pedir(Usuario actor,String ruta,int estado) throws Exception {
        var r=mvc.perform(get(ruta).with(user(actor.getEmail()))).andReturn();
        assertThat(r.getResponse().getStatus()).as(ruta+" "+r.getResponse().getContentType()).isEqualTo(estado);
        if(estado!=200) {assertThat(r.getResponse().getContentType()).contains("json"); assertThat(r.getResponse().getContentAsString()).doesNotContain("%PDF");}
        return r;
    }
    private String ruta(Mascota m) {return "/mascotas/"+m.getIdMascota()+"/historial-clinico/pdf";}
    private Usuario usuario() {var u=new Usuario();u.setNombre("NO_EXPORTAR_USUARIO_"+UUID.randomUUID());u.setEmail(UUID.randomUUID()+"@example.test");u.setPasswordHash("ficticio");u=usuarios.saveAndFlush(u);cuentas.add(u.getIdUsuario());return u;}
    private Mascota mascota(Usuario u) {var m=new Mascota();m.setPropietario(u);m.setNombre("Luna Álvarez");m.setEspecie("Perro");m.setFotoPerfil("http://127.0.0.1:9/no-descargar.jpg");return mascotas.saveAndFlush(m);}
    private EventoClinico evento(String tipo,String fecha,String nombre) {var e=new EventoClinico();e.setMascota(mascota);e.setRegistradoPor(propietario);e.setTipo(tipo);e.setNombre(nombre);e.setFecha(Instant.parse(fecha));e.setObservaciones("Observaciones con tildes");if(tipo.equals("MEDICACION"))e.setDosis("2 ml");if(tipo.equals("PESO"))e.setValorPeso(new BigDecimal("12.30"));if(tipo.equals("CONSULTA_VETERINARIA")){e.setMotivo("Control respiratorio");e.setDiagnostico("Diagnóstico clínico");}return eventos.saveAndFlush(e);}
}

