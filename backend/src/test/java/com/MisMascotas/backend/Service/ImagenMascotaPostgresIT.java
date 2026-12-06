package com.MisMascotas.backend.Service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import com.MisMascotas.backend.Entity.*;
import com.MisMascotas.backend.Integration.MercadoPagoGateway;
import com.MisMascotas.backend.Repository.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Casos límite de avatares, compatibilidad y atomicidad con HTTP y PostgreSQL reales. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("ci")
@EnabledIfEnvironmentVariable(named = "RUN_POSTGRES_PREMIUM_IT", matches = "true")
class ImagenMascotaPostgresIT {
    @Autowired MockMvc mvc;
    @Autowired MascotaService servicio;
    @Autowired org.springframework.transaction.PlatformTransactionManager transacciones;
    @Autowired JdbcTemplate sql;
    @Autowired UsuarioRepository usuarios;
    @Autowired MascotaRepository mascotas;
    @Autowired AccesoCompartidoRepository accesos;
    @Autowired SuscripcionRepository suscripciones;
    @Autowired PagoRepository pagos;
    @Autowired EstadoRepository estados;
    @MockitoBean Clock reloj;
    @MockitoBean EmailService correo;
    @MockitoBean MercadoPagoGateway proveedor;
    final JsonMapper json = JsonMapper.builder().build();
    final Instant ahora = Instant.parse("2030-01-31T15:00:00Z");
    final String fotoAnterior = "https://example.test/anterior.jpg";
    final String fotoNueva = "https://example.test/nueva.jpg";
    final List<UUID> cuentas = new ArrayList<>();
    Usuario propietario, familia, cuidador;
    Mascota mascota;

    @BeforeEach void preparar() {
        when(reloj.instant()).thenReturn(ahora);
        propietario = usuario(false); familia = usuario(false); cuidador = usuario(true);
        acceso(familia, PerfilCompartido.Familia); acceso(cuidador, PerfilCompartido.Cuidador);
        mascota = new Mascota(); mascota.setPropietario(propietario); mascota.setNombre("Nombre previo");
        mascota.setEspecie("Perro"); mascota.setFotoPerfil(fotoAnterior); mascota.setNotas("Notas previas");
        mascota.setPesoActual(new BigDecimal("10.00")); mascota.setFechaNacimiento(LocalDate.of(2020, 1, 1));
        mascota = mascotas.saveAndFlush(mascota);
    }

    @AfterEach void limpiar() {
        for (var id : cuentas) {
            sql.update("DELETE FROM evento_auditoria_pendiente WHERE actor_id=?", id);
            sql.update("DELETE FROM log_auditoria WHERE actor_id=?", id);
            sql.update("DELETE FROM acceso_compartido WHERE propietario_id=? OR invitado_id=?", id, id);
            sql.update("DELETE FROM mascota WHERE propietario_id=?", id);
            sql.update("DELETE FROM pago WHERE suscripcion_id IN (SELECT id_suscripcion FROM suscripcion WHERE usuario_id=?)", id);
            sql.update("DELETE FROM suscripcion WHERE usuario_id=?", id);
            sql.update("DELETE FROM usuario WHERE id_usuario=?", id);
        }
        verifyNoInteractions(proveedor, correo);
    }

    @ParameterizedTest
    @ValueSource(strings = {"perro-miel", "perro-manchas", "gato-gris", "gato-rayado", "ave-celeste", "ave-cresta", "conejo-crema", "conejo-oreja-doblada"})
    void freePuedeCrearConCualquierAvatarYReemplazarUnaFoto(String avatar) throws Exception {
        var pedido = conCambio(Map.of("tipo", "avatar", "avatarId", avatar));
        assertImagen(llamar(propietario, "POST", "/mascotas", pedido, 201), avatar, null);
        assertImagen(llamar(propietario, "PUT", ruta(), pedido, 200), avatar, null);
        assertPersistida(avatar, null);
    }

    @ParameterizedTest
    @ValueSource(strings = {"free", "vencido", "exacto"})
    void conservaQuitaYCambiaAAvatarSinPremium(String cobertura) throws Exception {
        if (!"free".equals(cobertura)) cobertura(cobertura);
        assertImagen(llamar(propietario, "PUT", ruta(), conCambio(Map.of("tipo", "foto", "url", fotoAnterior)), 200), null, fotoAnterior);
        assertImagen(llamar(propietario, "PUT", ruta(), conCambio(Map.of("tipo", "avatar", "avatarId", "gato-gris")), 200), "gato-gris", null);
        assertImagen(llamar(propietario, "PUT", ruta(), datos("Conservar avatar"), 200), "gato-gris", null);
        assertImagen(llamar(propietario, "PUT", ruta(), conFoto(null), 200), "gato-gris", null);
        var antes = estadoDatos();
        assertThat(llamar(propietario, "PUT", ruta(), conCambio(Map.of("tipo", "foto", "url", fotoNueva)), 403).get("codigo").asText()).isEqualTo("PREMIUM_REQUERIDO");
        assertThat(estadoDatos()).isEqualTo(antes);
        assertPersistida("gato-gris", null);
        assertImagen(llamar(propietario, "PUT", ruta(), conCambio(Map.of("tipo", "quitar")), 200), null, null);
        assertPersistida(null, null);
    }

    @Test void premiumPuedeAlternarAvatarYFotoYElContratoHeredadoTambienLimpiaElAvatar() throws Exception {
        cobertura("manual");
        var avatar = conCambio(Map.of("tipo", "avatar", "avatarId", "gato-gris"));
        llamar(propietario, "PUT", ruta(), avatar, 200);
        assertImagen(llamar(propietario, "PUT", ruta(), conCambio(Map.of("tipo", "foto", "url", fotoNueva)), 200), null, fotoNueva);
        assertPersistida(null, fotoNueva);
        llamar(propietario, "PUT", ruta(), avatar, 200);
        assertImagen(llamar(propietario, "PUT", ruta(), conFoto(fotoNueva), 200), null, fotoNueva);
        assertPersistida(null, fotoNueva);
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "null", "[]", "{\"tipo\":\"desconocido\"}",
        "{\"tipo\":\"avatar\",\"avatarId\":\"no-existe\"}",
        "{\"tipo\":\"avatar\",\"avatarId\":\"\"}",
        "{\"tipo\":\"avatar\",\"avatarId\":\"gato-gris\",\"url\":null}",
        "{\"tipo\":\"foto\",\"url\":true}",
        "{\"tipo\":\"foto\",\"url\":\"\"}",
        "{\"tipo\":\"quitar\",\"avatarId\":null}",
        "{\"tipo\":\"quitar\",\"extra\":true}"
    })
    void pedidosInvalidosDevuelven400YNoGuardanNiNombreNiImagen(String fragmento) throws Exception {
        var antes = estadoDatos();
        var pedido = conCambio(json.readTree(fragmento));
        for (String metodo : List.of("POST", "PUT")) {
            assertThat(llamar(propietario, metodo, "POST".equals(metodo) ? "/mascotas" : ruta(), pedido, 400).get("codigo").asText()).isEqualTo("ERROR_VALIDACION");
            assertThat(estadoDatos()).isEqualTo(antes);
        }
    }

    @ParameterizedTest @ValueSource(strings = {"null", "\"https://example.test/foto.jpg\""})
    void noPermiteCombinarFormatosAunqueUnoSeaNull(String foto) throws Exception {
        var pedido = conCambio(Map.of("tipo", "quitar"));
        pedido.put("fotoPerfil", json.readTree(foto));
        var antes = estadoDatos();
        llamar(propietario, "PUT", ruta(), pedido, 400);
        llamar(propietario, "POST", "/mascotas", pedido, 400);
        assertThat(estadoDatos()).isEqualTo(antes);
    }

    @ParameterizedTest
    @ValueSource(strings = {"ftp://example.test/foto.jpg", "javascript:alert(1)", "/foto.jpg", "https:///sin-host", "https://example.test/con espacio", " ", "https://example.test:99999/foto.jpg", "https://example.test:65536/foto.jpg"})
    void rechazaUrlsInvalidasEnAmbosContratos(String url) throws Exception {
        cobertura("manual");
        var antes = estadoDatos();
        for (var pedido : List.of(conFoto(url), conCambio(Map.of("tipo", "foto", "url", url)))) {
            llamar(propietario, "PUT", ruta(), pedido, 400);
            assertThat(estadoDatos()).isEqualTo(antes);
        }
    }

    @Test void limiteDeUrl255AceptaY256RechazaSinBorrarLoPrevio() throws Exception {
        cobertura("manual");
        String prefijo = "https://example.test/";
        String limite = prefijo + "a".repeat(255 - prefijo.length());
        llamar(propietario, "PUT", ruta(), conCambio(Map.of("tipo", "foto", "url", limite)), 200);
        assertPersistida(null, limite);
        var antes = estadoDatos();
        for (var pedido : List.of(conFoto(limite + "a"), conCambio(Map.of("tipo", "foto", "url", limite + "a")))) {
            llamar(propietario, "PUT", ruta(), pedido, 400);
            assertThat(estadoDatos()).isEqualTo(antes);
        }
    }

    @Test void aceptaElPuertoMaximoValido() throws Exception {
        cobertura("manual");
        String url = "https://example.test:65535/foto.jpg";
        assertImagen(llamar(propietario, "PUT", ruta(), conCambio(Map.of("tipo", "foto", "url", url)), 200), null, url);
        assertPersistida(null, url);
    }

    @Test void niAvatarEnRaizNiIndicadoresInternosEvadenLasReglas() throws Exception {
        var pedido = datos("No guardar"); pedido.put("avatarId", "gato-gris");
        var antes = estadoDatos();
        llamar(propietario, "PUT", ruta(), pedido, 400);
        assertThat(estadoDatos()).isEqualTo(antes);
        var foto = conCambio(Map.of("tipo", "foto", "url", fotoNueva));
        foto.put("fotoPerfilInformada", false);
        llamar(propietario, "PUT", ruta(), foto, 403);
        assertThat(estadoDatos()).isEqualTo(antes);
    }

    @Test void premiumDelInvitadoNoPermiteCambiarNiQuitarImagenDelPropietario() throws Exception {
        var antes = estadoDatos();
        for (var actor : List.of(familia, cuidador)) {
            for (var cambio : List.of(Map.of("tipo", "avatar", "avatarId", "gato-gris"), Map.of("tipo", "foto", "url", fotoNueva), Map.of("tipo", "quitar"))) {
                assertThat(llamar(actor, "PUT", ruta(), conCambio(cambio), 403).get("codigo").asText()).isEqualTo("ACCESO_DENEGADO");
                assertThat(estadoDatos()).isEqualTo(antes);
            }
        }
        llamar(propietario, "PUT", ruta(), conCambio(Map.of("tipo", "avatar", "avatarId", "gato-gris")), 200);
        for (var actor : List.of(familia, cuidador)) assertImagen(llamar(actor, "GET", ruta(), null, 200), "gato-gris", null);
        var ajeno = usuario(true);
        llamar(ajeno, "PUT", ruta(), conCambio(Map.of("tipo", "quitar")), 403);
        assertPersistida("gato-gris", null);
    }

    @Test void premiumVencidoEntreOperacionesNoBorraElAvatarAnteUnRechazo() throws Exception {
        cobertura("mensual");
        llamar(propietario, "PUT", ruta(), conCambio(Map.of("tipo", "avatar", "avatarId", "gato-gris")), 200);
        when(reloj.instant()).thenReturn(ahora.plusSeconds(3600));
        var antes = estadoDatos();
        llamar(propietario, "PUT", ruta(), conCambio(Map.of("tipo", "foto", "url", fotoNueva)), 403);
        assertThat(estadoDatos()).isEqualTo(antes);
        assertPersistida("gato-gris", null);
    }

    @Test void mascotaEliminadaNoSeReactivaAlElegirImagen() throws Exception {
        llamar(propietario, "DELETE", ruta(), null, 204);
        var antes = estadoDatos();
        llamar(propietario, "PUT", ruta(), conCambio(Map.of("tipo", "avatar", "avatarId", "gato-gris")), 404);
        assertThat(estadoDatos()).isEqualTo(antes);
    }

    @Test void postgresImpideGuardarAmbasImagenesInclusoConSqlDirecto() {
        var antes = estadoDatos();
        assertThatThrownBy(() -> sql.update("UPDATE mascota SET avatar_id='gato-gris' WHERE id_mascota=?", mascota.getIdMascota()))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        assertThat(estadoDatos()).isEqualTo(antes);
    }

    @Test void edicionConcurrenteSinIntencionNoRestauraLaFotoAnterior() throws Exception {
        comprobarConcurrencia(conCambio(Map.of("tipo", "avatar", "avatarId", "gato-gris")), datos("Segundo nombre"));
        assertPersistida("gato-gris", null);
        assertThat(mascotas.findById(mascota.getIdMascota()).orElseThrow().getNombre()).isEqualTo("Segundo nombre");
    }

    @Test void cambiosConcurrentesTerminanEnUnaSolaImagenCompleta() throws Exception {
        cobertura("manual");
        comprobarConcurrencia(conCambio(Map.of("tipo", "foto", "url", fotoNueva)), conCambio(Map.of("tipo", "avatar", "avatarId", "gato-gris")));
        assertPersistida("gato-gris", null);
    }

    private void comprobarConcurrencia(Map<String, Object> primero, Map<String, Object> segundo) throws Exception {
        var ejecutor = java.util.concurrent.Executors.newFixedThreadPool(2);
        var primeraGuardada = new java.util.concurrent.CountDownLatch(1);
        var segundaIniciada = new java.util.concurrent.CountDownLatch(1);
        var liberarPrimera = new java.util.concurrent.CountDownLatch(1);
        UUID id = mascota.getIdMascota(); UUID actor = propietario.getIdUsuario();
        var tx = new org.springframework.transaction.support.TransactionTemplate(transacciones);
        try {
            var uno = ejecutor.submit(() -> tx.execute(estado -> {
                var resultado = servicio.editar(id, json.convertValue(primero, com.MisMascotas.backend.DTO.MascotaRequestDTO.class), actor);
                primeraGuardada.countDown();
                try {
                    if (!liberarPrimera.await(10, java.util.concurrent.TimeUnit.SECONDS)) throw new IllegalStateException("No se liberó la transacción de prueba");
                } catch (InterruptedException ex) { Thread.currentThread().interrupt(); throw new IllegalStateException(ex); }
                return resultado;
            }));
            assertThat(primeraGuardada.await(10, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
            var dos = ejecutor.submit(() -> {
                segundaIniciada.countDown();
                return servicio.editar(id, json.convertValue(segundo, com.MisMascotas.backend.DTO.MascotaRequestDTO.class), actor);
            });
            assertThat(segundaIniciada.await(5, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
            assertThatThrownBy(() -> dos.get(250, java.util.concurrent.TimeUnit.MILLISECONDS))
                    .isInstanceOf(java.util.concurrent.TimeoutException.class);
            liberarPrimera.countDown();
            uno.get(10, java.util.concurrent.TimeUnit.SECONDS);
            dos.get(10, java.util.concurrent.TimeUnit.SECONDS);
        } finally {
            liberarPrimera.countDown(); ejecutor.shutdownNow();
            ejecutor.awaitTermination(15, java.util.concurrent.TimeUnit.SECONDS);
        }
    }

    private Map<String, Object> conCambio(Object cambio) { var pedido = datos("Nombre nuevo"); pedido.put("cambioImagen", cambio); return pedido; }
    private void assertImagen(JsonNode respuesta, String avatar, String foto) {
        assertThat(respuesta.has("avatarId")).isTrue(); assertThat(respuesta.has("fotoPerfil")).isTrue();
        assertThat(respuesta.get("avatarId").isNull() ? null : respuesta.get("avatarId").asText()).isEqualTo(avatar);
        assertThat(respuesta.get("fotoPerfil").isNull() ? null : respuesta.get("fotoPerfil").asText()).isEqualTo(foto);
    }
    private void assertPersistida(String avatar, String foto) {
        var actual = mascotas.findById(mascota.getIdMascota()).orElseThrow();
        assertThat(actual.getAvatarId()).isEqualTo(avatar); assertThat(actual.getFotoPerfil()).isEqualTo(foto);
    }

    private Map<String, Object> estadoDatos() {
        var r = new HashMap<String, Object>();
        r.put("mascotas", sql.queryForList("SELECT * FROM mascota WHERE propietario_id=? ORDER BY id_mascota", propietario.getIdUsuario()));
        r.put("propietario", sql.queryForList("SELECT * FROM usuario WHERE id_usuario=?", propietario.getIdUsuario()));
        r.put("suscripciones", sql.queryForList("SELECT * FROM suscripcion WHERE usuario_id=? ORDER BY id_suscripcion", propietario.getIdUsuario()));
        r.put("pagos", sql.queryForList("SELECT p.* FROM pago p JOIN suscripcion s ON p.suscripcion_id=s.id_suscripcion WHERE s.usuario_id=? ORDER BY p.id_pago", propietario.getIdUsuario()));
        for (var uid : cuentas) {
            r.put("auditoria-"+uid, sql.queryForList("SELECT * FROM log_auditoria WHERE actor_id=? ORDER BY id_log", uid));
            r.put("pendientes-"+uid, sql.queryForList("SELECT * FROM evento_auditoria_pendiente WHERE actor_id=? ORDER BY id_evento", uid));
        }
        return r;
    }

    private void cobertura(String caso) {
        if (List.of("manual", "vencido", "exacto", "sin_fecha").contains(caso)) {
            propietario.setEsPremium(true); propietario = usuarios.saveAndFlush(propietario);
        }
        if ("manual".equals(caso)) return;
        var s = new Suscripcion(); s.setUsuario(propietario); s.setTipoPlan("anual".equals(caso) ? "PREMIUM_ANUAL" : "PREMIUM_MENSUAL");
        s.setEstadoCatalogo(estados.findByEntidadAndNombre("SUSCRIPCION", "cancelada".equals(caso) ? "CANCELADA" : "ACTIVA").orElseThrow());
        s.setEstadoMercadopago("cancelada".equals(caso) ? "cancelled" : "pausada".equals(caso) ? "paused" : "authorized");
        s.setFechaVencimiento("sin_fecha".equals(caso) ? null : "exacto".equals(caso) ? ahora : "vencido".equals(caso) ? ahora.minusSeconds(1) : ahora.plusSeconds(3600));
        s = suscripciones.saveAndFlush(s);
        var p = new Pago(); p.setSuscripcion(s); p.setMonto(new BigDecimal("anual".equals(caso) ? "40000" : "4000"));
        p.setFechaPago(ahora.minusSeconds(3600));
        p.setEstadoCatalogo(estados.findByEntidadAndNombre("PAGO", "sin_pago".equals(caso) ? "RECHAZADO" : "APROBADO").orElseThrow());
        pagos.saveAndFlush(p);
    }

    private Usuario usuario(boolean premium) {
        var u = new Usuario(); u.setNombre("Foto de perfil QA"); u.setEmail(UUID.randomUUID()+"@example.test");
        u.setPasswordHash("hash-ficticio"); u.setEsPremium(premium); u = usuarios.saveAndFlush(u); cuentas.add(u.getIdUsuario()); return u;
    }
    private void acceso(Usuario invitado, PerfilCompartido perfil) { accesos.saveAndFlush(AccesoCompartido.builder().propietario(propietario).invitado(invitado).perfil(perfil).fechaIngreso(ahora).build()); }
    private String ruta() { return "/mascotas/" + mascota.getIdMascota(); }
    private Map<String, Object> datos(String nombre) { return new LinkedHashMap<>(Map.of("nombre", nombre, "especie", "Perro", "fechaNacimiento", "2020-01-01", "fechaAproximada", false, "pesoActual", 12.5, "notas", "Notas nuevas")); }
    private Map<String, Object> conFoto(String foto) { var r = datos("Nombre nuevo"); r.put("fotoPerfil", foto); return r; }
    private JsonNode llamar(Usuario actor, String metodo, String ruta, Object cuerpo, int esperado) throws Exception {
        var peticion = request(HttpMethod.valueOf(metodo), ruta).with(user(actor.getEmail()));
        if (cuerpo != null) peticion.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(cuerpo));
        var respuesta = mvc.perform(peticion).andReturn().getResponse();
        assertThat(respuesta.getStatus()).as(metodo+" "+ruta+": "+respuesta.getContentAsString()).isEqualTo(esperado);
        return respuesta.getContentAsString().isEmpty() ? null : json.readTree(respuesta.getContentAsString());
    }
}
