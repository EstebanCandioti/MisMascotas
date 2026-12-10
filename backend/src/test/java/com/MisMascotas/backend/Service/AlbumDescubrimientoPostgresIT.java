package com.MisMascotas.backend.Service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import java.time.*;
import java.util.*;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.*;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import com.MisMascotas.backend.Entity.*;
import com.MisMascotas.backend.Integration.MercadoPagoGateway;
import com.MisMascotas.backend.Repository.*;
import com.MisMascotas.backend.Security.JwtService;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Descubrimiento HTTP con PostgreSQL real; cada caso prepara y retira sus propios datos. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("ci")
@EnabledIfEnvironmentVariable(named = "RUN_POSTGRES_PREMIUM_IT", matches = "true")
class AlbumDescubrimientoPostgresIT {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate sql;
    @Autowired UsuarioRepository usuarios;
    @Autowired MascotaRepository mascotas;
    @Autowired AlbumRepository albumes;
    @Autowired AlbumMascotaRepository relaciones;
    @Autowired FotoRepository fotos;
    @Autowired AccesoCompartidoRepository accesos;
    @Autowired AlbumService servicio;
    @Autowired JwtService jwt;
    @Autowired PasswordEncoder encoder;
    @Autowired EntityManagerFactory entityManagerFactory;
    @MockitoBean Clock reloj;
    @MockitoBean EmailService correo;
    @MockitoBean MercadoPagoGateway proveedor;
    final JsonMapper json = JsonMapper.builder().build();
    final List<UUID> cuentas = new ArrayList<>();
    final Instant ahora = Instant.parse("2030-01-31T15:00:00Z");
    Usuario propietario, familia, cuidador, ajeno;
    Mascota mascota;
    Album album;
    Foto foto;

    @BeforeEach void preparar() {
        when(reloj.instant()).thenReturn(ahora);
        propietario = usuario(); familia = usuario(); cuidador = usuario(); ajeno = usuario();
        mascota = mascota(propietario, "Luna María 🐾");
        acceso(familia, PerfilCompartido.Familia); acceso(cuidador, PerfilCompartido.Cuidador);
        album = album(mascota, "Recuerdos");
        foto = fotos.saveAndFlush(Foto.builder().album(album).subidaPor(propietario)
                .urlArchivo("https://example.test/recuerdo.jpg").formato("jpg").build());
    }

    @AfterEach void limpiar() {
        for (var id : cuentas) {
            sql.update("DELETE FROM evento_auditoria_pendiente WHERE actor_id=?", id);
            sql.update("DELETE FROM log_auditoria WHERE actor_id=?", id);
            sql.update("DELETE FROM refresh_token WHERE usuario_id=?", id);
            sql.update("DELETE FROM codigo_verificacion WHERE usuario_id=?", id);
        }
        for (var id : cuentas) {
            sql.update("DELETE FROM foto WHERE album_id IN (SELECT id_album FROM album WHERE creado_por_id=?)", id);
            sql.update("DELETE FROM album_mascota WHERE id_album IN (SELECT id_album FROM album WHERE creado_por_id=?)", id);
            sql.update("DELETE FROM album WHERE creado_por_id=?", id);
        }
        for (var id : cuentas) {
            sql.update("DELETE FROM acceso_compartido WHERE propietario_id=? OR invitado_id=?", id, id);
            sql.update("DELETE FROM mascota WHERE propietario_id=?", id);
            sql.update("DELETE FROM usuario WHERE id_usuario=?", id);
        }
        verifyNoInteractions(proveedor);
    }

    @Test void descubreRecuerdosSinUuidDeEntradaYConservaMetadatosSinEscrituras() throws Exception {
        comprobarMetadatos(listado(propietario).get(0), mascota, false);
        llamar(propietario, "DELETE", "/mascotas/" + mascota.getIdMascota(), null, 204);
        var antes = estado();
        for (var actor : List.of(propietario, familia, cuidador)) {
            var resultado = listado(actor);
            assertThat(resultado.size()).isEqualTo(1);
            comprobarMetadatos(resultado.get(0), mascota, true);
            var detalle = llamar(actor, "GET", rutaAlbum(), null, 200);
            assertThat(resultado.get(0)).isEqualTo(detalle);
            var porMascota = llamar(actor, "GET", "/mascotas/" + mascota.getIdMascota() + "/albumes", null, 200);
            assertThat(porMascota.get(0)).isEqualTo(detalle);
            llamar(actor, "GET", "/mascotas/" + mascota.getIdMascota(), null, 404);
            llamar(actor, "GET", "/mascotas/" + mascota.getIdMascota() + "/eventos-clinicos", null, 404);
        }
        assertThat(estado()).isEqualTo(antes);
    }

    @Test void unaSesionNuevaConLoginYDosFactoresDescubreLosMismosRecuerdos() throws Exception {
        propietario.setPasswordHash(encoder.encode("PruebaAlbumes2026!")); usuarios.saveAndFlush(propietario);
        llamar(propietario, "DELETE", "/mascotas/" + mascota.getIdMascota(), null, 204);
        String primera = iniciarSesion();
        var primero = conBearer("GET", "/albumes", primera, null, 200);
        String segunda = iniciarSesion();
        var antes = estado();
        assertThat(conBearer("GET", "/albumes", segunda, null, 200)).isEqualTo(primero);
        comprobarMetadatos(primero.get(0), mascota, true);
        assertThat(estado()).isEqualTo(antes);
    }

    @Test void elPropietarioRealNoSeInfiereDelCreadorHistorico() throws Exception {
        album.setCreadoPor(ajeno); albumes.saveAndFlush(album);
        var dto = listado(propietario).get(0);
        assertThat(dto.get("creadoPorId").asText()).isEqualTo(ajeno.getIdUsuario().toString());
        comprobarMetadatos(dto, mascota, false);
        assertThat(listado(ajeno).size()).isZero();
    }

    @ParameterizedTest @ValueSource(strings = {"Familia", "Cuidador"})
    void listaCompartidaNoDependeDelPremiumDelInvitado(String perfil) throws Exception {
        var invitado = "Familia".equals(perfil) ? familia : cuidador;
        assertThat(listado(invitado).size()).isEqualTo(1);
        invitado.setEsPremium(true); usuarios.saveAndFlush(invitado);
        assertThat(listado(invitado).size()).isEqualTo(1);
        llamar(invitado, "DELETE", rutaAlbum(), null, 403);
    }

    @ParameterizedTest @ValueSource(strings = {"revocarFamilia", "revocarCuidador", "salirFamilia", "salirCuidador"})
    void revocacionOSalidaRetiraElAlbumSinAlterarOtrosAccesos(String caso) throws Exception {
        var invitado = caso.endsWith("Familia") ? familia : cuidador;
        llamar(propietario, "DELETE", "/mascotas/" + mascota.getIdMascota(), null, 204);
        assertThat(listado(invitado).size()).isEqualTo(1);
        var acceso = accesos.findByPropietario_IdUsuarioAndInvitado_IdUsuarioAndActivoTrue(
                propietario.getIdUsuario(), invitado.getIdUsuario()).orElseThrow();
        if (caso.startsWith("revocar"))
            llamar(propietario, "DELETE", "/cuidado-compartido/accesos/" + acceso.getIdAcceso(), null, 200);
        else llamar(invitado, "POST", "/cuidado-compartido/accesos/" + acceso.getIdAcceso() + "/salir", null, 200);
        var antes = estado();
        assertThat(listado(invitado).size()).isZero();
        llamar(invitado, "GET", rutaAlbum(), null, 403);
        llamar(invitado, "GET", rutaAlbum() + "/fotos", null, 403);
        assertThat(listado(propietario).size()).isEqualTo(1);
        assertThat(listado(invitado == familia ? cuidador : familia).size()).isEqualTo(1);
        assertThat(estado()).isEqualTo(antes);
    }

    @Test void cuentasInactivasNoConcedenLecturaCompartida() throws Exception {
        String token = jwt.generarToken(propietario);
        propietario.setActivo(false); usuarios.saveAndFlush(propietario);
        assertThat(listado(familia).size()).isZero();
        assertThat(listado(cuidador).size()).isZero();
        llamar(familia, "GET", rutaAlbum(), null, 403);
        assertThat(conBearer("GET", "/albumes", token, null, 401).get("codigo").asText()).isEqualTo("NO_AUTENTICADO");
    }

    @Test void invitadoInactivoTampocoDescubreRecuerdos() throws Exception {
        String token = jwt.generarToken(familia);
        familia.setActivo(false); usuarios.saveAndFlush(familia);
        assertThat(listado(familia).size()).isZero();
        assertThat(conBearer("GET", "/albumes", token, null, 401).get("codigo").asText()).isEqualTo("NO_AUTENTICADO");
        assertThat(listado(propietario).size()).isEqualTo(1);
    }

    @Test void listaVaciaNoFiltraDatosAjenosNiAceptaSeleccionarOtraIdentidad() throws Exception {
        assertThat(listado(ajeno).size()).isZero();
        assertThat(llamar(ajeno, "GET", "/albumes?usuarioId=" + propietario.getIdUsuario(), null, 200).size()).isZero();
        var respuesta = mvc.perform(request(HttpMethod.GET, "/albumes")).andReturn().getResponse();
        assertThat(respuesta.getStatus()).isEqualTo(401);
        assertThat(json.readTree(respuesta.getContentAsString()).get("codigo").asText()).isEqualTo("NO_AUTENTICADO");
        assertThat(conBearer("GET", "/albumes", jwt.generarTokenPreAuth(propietario), null, 401)
                .get("codigo").asText()).isEqualTo("NO_AUTENTICADO");
    }

    @Test void excluyeAlbumesEliminadosYAlbumesSinAsociacionesVigentes() throws Exception {
        llamar(propietario, "DELETE", rutaAlbum(), null, 204);
        assertThat(listado(propietario).size()).isZero();
        var sinVinculo = album(mascota, "Asociación retirada");
        sql.update("UPDATE album_mascota SET fecha_eliminacion=? WHERE id_album=?", java.sql.Timestamp.from(ahora), sinVinculo.getIdAlbum());
        albumes.saveAndFlush(Album.builder().creadoPor(propietario).nombre("Sin mascota").build());
        assertThat(listado(propietario).size()).isZero();
    }

    @Test void cuentaSoloFotosActivasYDevuelveCeroSiNoHayFotos() throws Exception {
        var vacio = album(mascota, "Vacío");
        fotos.saveAndFlush(Foto.builder().album(album).subidaPor(propietario).formato("jpg")
                .urlArchivo("https://example.test/eliminada.jpg").fechaEliminacion(ahora).build());
        var resultado = listado(propietario);
        for (var dto : resultado) assertThat(dto.get("cantidadFotos").asInt())
                .isEqualTo(dto.get("idAlbum").asText().equals(vacio.getIdAlbum().toString()) ? 0 : 1);
        assertThat(resultado.size()).isEqualTo(2);
    }

    @Test void variasAsociacionesNoDuplicanYUsanLaMismaMascotaPrincipalQueElDetalle() throws Exception {
        var otra = mascota(propietario, "Sol ñ");
        relaciones.saveAndFlush(AlbumMascota.builder().album(album).mascota(otra).build());
        var principal = mascota.getIdMascota().compareTo(otra.getIdMascota()) < 0 ? mascota : otra;
        for (var actor : List.of(propietario, familia, cuidador)) {
            var resultado = listado(actor);
            assertThat(resultado.size()).isEqualTo(1);
            comprobarMetadatos(resultado.get(0), principal, false);
            assertThat(resultado.get(0)).isEqualTo(llamar(actor, "GET", rutaAlbum(), null, 200));
        }
    }

    @Test void unaAsociacionAjenaInclusoConMascotaEliminadaExcluyeTodoElAlbum() throws Exception {
        var otra = mascota(ajeno, "Ajena");
        var relacion = relaciones.saveAndFlush(AlbumMascota.builder().album(album).mascota(otra).build());
        for (var actor : List.of(propietario, familia, cuidador, ajeno)) assertThat(listado(actor).size()).isZero();
        llamar(ajeno, "DELETE", "/mascotas/" + otra.getIdMascota(), null, 204);
        assertThat(listado(propietario).size()).isZero();
        llamar(propietario, "GET", rutaAlbum(), null, 403);
        relacion.setFechaEliminacion(ahora); relaciones.saveAndFlush(relacion);
        assertThat(listado(propietario).size()).isEqualTo(1);
        assertThat(listado(ajeno).size()).isZero();
    }

    @Test void metadatosTambienSeDevuelvenAlCrearEditarYListarPorMascota() throws Exception {
        propietario.setEsPremium(true); usuarios.saveAndFlush(propietario);
        var cuerpo = Map.of("nombre", "Álbum ñ 🐾", "mascotaId", mascota.getIdMascota());
        var creado = llamar(propietario, "POST", "/mascotas/" + mascota.getIdMascota() + "/albumes", cuerpo, 201);
        comprobarMetadatos(creado, mascota, false);
        var editado = llamar(propietario, "PUT", "/albumes/" + creado.get("idAlbum").asText(), cuerpo, 200);
        for (var campo : List.of("idAlbum", "nombre", "descripcion", "mascotaId", "creadoPorId",
                "cantidadFotos", "nombreMascota", "mascotaEliminada", "propietarioId"))
            assertThat(editado.get(campo)).as(campo).isEqualTo(creado.get(campo));
        // PostgreSQL conserva microsegundos; el alta aún puede contener nanosegundos de Java.
        assertThat(Duration.between(Instant.parse(creado.get("creadoEn").asText()),
                Instant.parse(editado.get("creadoEn").asText())).abs()).isLessThan(Duration.ofNanos(1000));
        var porMascota = llamar(propietario, "GET", "/mascotas/" + mascota.getIdMascota() + "/albumes", null, 200);
        for (var dto : porMascota) comprobarMetadatos(dto, mascota, false);
    }

    @Test void ordenaPorFechaDescendenteYUuidEnLosEmpates() throws Exception {
        var segundo = album(mascota, "Segundo");
        var tercero = album(mascota, "Tercero");
        for (var a : List.of(album, segundo)) sql.update("UPDATE album SET creado_en=? WHERE id_album=?", java.sql.Timestamp.from(ahora), a.getIdAlbum());
        sql.update("UPDATE album SET creado_en=? WHERE id_album=?", java.sql.Timestamp.from(ahora.plusSeconds(1)), tercero.getIdAlbum());
        var esperados = sql.queryForList("SELECT id_album FROM album WHERE creado_por_id=? ORDER BY creado_en DESC, id_album", UUID.class, propietario.getIdUsuario());
        var obtenidos = new ArrayList<UUID>();
        for (var dto : listado(propietario)) obtenidos.add(UUID.fromString(dto.get("idAlbum").asText()));
        assertThat(obtenidos).containsExactlyElementsOf(esperados);
    }

    @Test void elListadoCargaRelacionesYConteosEnDosConsultasSinConsultasPorAlbum() {
        for (int i = 0; i < 10; i++) album(mascota(propietario, "Mascota " + i), "Recuerdo " + i);
        var estadisticas = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        boolean habilitadas = estadisticas.isStatisticsEnabled();
        try {
            estadisticas.setStatisticsEnabled(true); estadisticas.clear();
            var resultado = servicio.listarAccesibles(propietario.getIdUsuario());
            assertThat(resultado).hasSize(11);
            assertThat(resultado).allSatisfy(dto -> assertThat(dto.nombreMascota()).isNotBlank());
            assertThat(estadisticas.getPrepareStatementCount()).isEqualTo(2);
        } finally { estadisticas.setStatisticsEnabled(habilitadas); }
    }

    @Test void altaMultipleCreaTodasLasRelacionesYConservaRecuerdosAlEliminarUnaMascota() throws Exception {
        propietario.setEsPremium(true); usuarios.saveAndFlush(propietario);
        var otra = mascota(propietario, "Sol gato");
        var pedido = Map.of("nombre", "Juntos 🐾", "mascotaIds", List.of(mascota.getIdMascota(), otra.getIdMascota()));
        var creado = llamar(propietario, "POST", "/albumes", pedido, 201);
        var id = creado.get("idAlbum").asText();
        assertThat(creado.get("mascotas").size()).isEqualTo(2);
        assertThat(sql.queryForObject("SELECT count(*) FROM album_mascota WHERE id_album=?", Integer.class, UUID.fromString(id))).isEqualTo(2);
        llamar(propietario, "DELETE", "/mascotas/" + mascota.getIdMascota(), null, 204);
        for (var actor : List.of(propietario, familia, cuidador)) {
            var detalle = llamar(actor, "GET", "/albumes/" + id, null, 200);
            assertThat(detalle.get("mascotas").size()).isEqualTo(2);
            int eliminadas = 0;
            for (var m : detalle.get("mascotas")) if (m.get("mascotaEliminada").asBoolean()) eliminadas++;
            assertThat(eliminadas).isEqualTo(1);
            var encontrados = new ArrayList<JsonNode>();
            for (var a : listado(actor)) if (a.get("idAlbum").asText().equals(id)) encontrados.add(a);
            assertThat(encontrados).hasSize(1);
            assertThat(encontrados.getFirst()).isEqualTo(detalle);
        }
        var editado = llamar(propietario, "PUT", "/albumes/" + id, Map.of("nombre", "Nuevo nombre", "descripcion", "Juntos"), 200);
        assertThat(editado.get("mascotas").size()).isEqualTo(2);
        assertThat(editado.get("nombre").asText()).isEqualTo("Nuevo nombre");
    }

    @ParameterizedTest @ValueSource(strings = {"vacia", "ausente", "nula", "elementoNulo", "repetida", "uuidInvalido"})
    void altaMultipleRechazaColeccionesInvalidasSinGuardar(String caso) throws Exception {
        propietario.setEsPremium(true); usuarios.saveAndFlush(propietario);
        var pedido = new HashMap<String, Object>(); pedido.put("nombre", "No guardar");
        switch (caso) {
            case "vacia" -> pedido.put("mascotaIds", List.of());
            case "nula" -> pedido.put("mascotaIds", null);
            case "elementoNulo" -> pedido.put("mascotaIds", Arrays.asList(mascota.getIdMascota(), null));
            case "repetida" -> pedido.put("mascotaIds", List.of(mascota.getIdMascota(), mascota.getIdMascota()));
            case "uuidInvalido" -> pedido.put("mascotaIds", List.of("no-es-uuid"));
            default -> { }
        }
        var antes = estado();
        assertThat(llamar(propietario, "POST", "/albumes", pedido, 400).get("codigo").asText()).isEqualTo("ERROR_VALIDACION");
        assertThat(estado()).isEqualTo(antes);
    }

    @ParameterizedTest @ValueSource(strings = {"ajena", "inexistente", "eliminada", "free", "familiar", "cuidador"})
    void altaMultipleNoGuardaParcialmenteSiAlgunaMascotaOActorNoEsApto(String caso) throws Exception {
        propietario.setEsPremium(!caso.equals("free")); usuarios.saveAndFlush(propietario);
        var segunda = mascota(caso.equals("ajena") ? ajeno : propietario, "Segunda");
        if (caso.equals("eliminada")) { segunda.setFechaEliminacion(ahora); mascotas.saveAndFlush(segunda); }
        var actor = caso.equals("familiar") ? familia : caso.equals("cuidador") ? cuidador : propietario;
        UUID id = caso.equals("inexistente") ? UUID.randomUUID() : segunda.getIdMascota();
        var antes = estado();
        int esperado = List.of("inexistente", "eliminada").contains(caso) ? 404 : 403;
        llamar(actor, "POST", "/albumes", Map.of("nombre", "No guardar", "mascotaIds", List.of(mascota.getIdMascota(), id)), esperado);
        assertThat(estado()).isEqualTo(antes);
    }

    @Test void editarTextoNoReasignaMascotasNiHabilitaInvitados() throws Exception {
        propietario.setEsPremium(true); usuarios.saveAndFlush(propietario);
        var otra = mascota(propietario, "Otra");
        var creado = llamar(propietario, "POST", "/albumes", Map.of("nombre", "Dos", "mascotaIds", List.of(mascota.getIdMascota(), otra.getIdMascota())), 201);
        var ruta = "/albumes/" + creado.get("idAlbum").asText();
        var actualizado = llamar(propietario, "PUT", ruta, Map.of("nombre", "Texto", "mascotaIds", List.of(UUID.randomUUID())), 200);
        assertThat(actualizado.get("mascotas")).isEqualTo(creado.get("mascotas"));
        for (var invitado : List.of(familia, cuidador)) {
            invitado.setEsPremium(true); usuarios.saveAndFlush(invitado);
            llamar(invitado, "PUT", ruta, Map.of("nombre", "No cambiar"), 403);
            llamar(invitado, "DELETE", ruta, null, 403);
        }
    }

    @ParameterizedTest @ValueSource(strings = {"a", "á", "🐾"})
    void altaYEdicionGlobalConservan150PuntosDeCodigoYRechazan151(String caracter) throws Exception {
        propietario.setEsPremium(true); usuarios.saveAndFlush(propietario);
        var otra = mascota(propietario, "Otra");
        var ids = List.of(mascota.getIdMascota(), otra.getIdMascota());
        var creado = llamar(propietario, "POST", "/albumes", Map.of("nombre", caracter.repeat(150), "mascotaIds", ids), 201);
        assertThat(creado.get("nombre").asText()).isEqualTo(caracter.repeat(150));
        var antes = estado();
        llamar(propietario, "POST", "/albumes", Map.of("nombre", caracter.repeat(151), "mascotaIds", ids), 400);
        assertThat(estado()).isEqualTo(antes);
        String ruta = "/albumes/" + creado.get("idAlbum").asText();
        var actualizado = llamar(propietario, "PUT", ruta, Map.of("nombre", caracter.repeat(150), "descripcion", "Conservar"), 200);
        assertThat(actualizado.get("nombre").asText()).isEqualTo(caracter.repeat(150));
        llamar(propietario, "PUT", ruta, Map.of("nombre", caracter.repeat(151)), 400);
        assertThat(llamar(propietario, "GET", ruta, null, 200)).isEqualTo(actualizado);
        var esperadas = ids.stream().map(UUID::toString).sorted().toList();
        var obtenidas = new java.util.ArrayList<String>();
        for (var m : actualizado.get("mascotas")) obtenidas.add(m.get("mascotaId").asText());
        assertThat(obtenidas).isEqualTo(esperadas);
        for (UUID id : ids) {
            var porMascota = llamar(propietario, "GET", "/mascotas/" + id + "/albumes", null, 200);
            boolean encontrada = false;
            for (var dto : porMascota) if (dto.get("idAlbum").equals(creado.get("idAlbum"))) {
                assertThat(dto.get("mascotas")).isEqualTo(actualizado.get("mascotas")); encontrada = true;
            }
            assertThat(encontrada).isTrue();
        }
    }

    private void comprobarMetadatos(JsonNode dto, Mascota m, boolean eliminada) {
        assertThat(dto.get("mascotaId").asText()).isEqualTo(m.getIdMascota().toString());
        assertThat(dto.get("nombreMascota").asText()).isEqualTo(m.getNombre());
        assertThat(dto.get("mascotaEliminada").asBoolean()).isEqualTo(eliminada);
        assertThat(dto.get("propietarioId").asText()).isEqualTo(m.getPropietario().getIdUsuario().toString());
    }
    private Usuario usuario() {
        var u = new Usuario(); u.setNombre("Descubrimiento QA"); u.setEmail("web-alb03-" + UUID.randomUUID() + "@example.test");
        u.setPasswordHash("hash-ficticio"); u = usuarios.saveAndFlush(u); cuentas.add(u.getIdUsuario()); return u;
    }
    private Mascota mascota(Usuario u, String nombre) {
        var m = new Mascota(); m.setPropietario(u); m.setNombre(nombre); m.setEspecie("Perro");
        m.setFechaNacimiento(LocalDate.of(2020, 1, 1)); return mascotas.saveAndFlush(m);
    }
    private Album album(Mascota m, String nombre) {
        var a = albumes.saveAndFlush(Album.builder().creadoPor(propietario).nombre(nombre).build());
        relaciones.saveAndFlush(AlbumMascota.builder().album(a).mascota(m).build()); return a;
    }
    private void acceso(Usuario u, PerfilCompartido perfil) {
        accesos.saveAndFlush(AccesoCompartido.builder().propietario(propietario).invitado(u).perfil(perfil).build());
    }
    private String rutaAlbum() { return "/albumes/" + album.getIdAlbum(); }
    private JsonNode listado(Usuario actor) throws Exception { return llamar(actor, "GET", "/albumes", null, 200); }
    private String iniciarSesion() throws Exception {
        var login = conBearer("POST", "/auth/login", null, Map.of("email", propietario.getEmail(), "password", "PruebaAlbumes2026!"), 200);
        String codigo = sql.queryForObject("SELECT codigo FROM codigo_verificacion WHERE usuario_id=? AND usado=false ORDER BY orden_emision DESC LIMIT 1", String.class, propietario.getIdUsuario());
        return conBearer("POST", "/auth/verificar-codigo", login.get("token").asText(), Map.of("codigo", codigo), 200).get("accessToken").asText();
    }
    private JsonNode conBearer(String metodo, String ruta, String token, Object cuerpo, int esperado) throws Exception {
        var peticion = request(HttpMethod.valueOf(metodo), ruta).servletPath(ruta);
        if (token != null) peticion.header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
        if (cuerpo != null) peticion.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(cuerpo));
        var respuesta = mvc.perform(peticion).andReturn().getResponse();
        // No incluir credenciales o respuestas de sesión en los informes ante un fallo.
        assertThat(respuesta.getStatus()).as(metodo + " " + ruta).isEqualTo(esperado);
        return json.readTree(respuesta.getContentAsString());
    }
    private JsonNode llamar(Usuario actor, String metodo, String ruta, Object cuerpo, int esperado) throws Exception {
        var peticion = request(HttpMethod.valueOf(metodo), ruta).with(user(actor.getEmail()));
        if (cuerpo != null) peticion.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(cuerpo));
        var respuesta = mvc.perform(peticion).andReturn().getResponse();
        assertThat(respuesta.getStatus()).as(metodo + " " + ruta).isEqualTo(esperado);
        return esperado == 204 ? null : json.readTree(respuesta.getContentAsString());
    }
    private Map<String, Object> estado() {
        var resultado = new HashMap<String, Object>();
        for (var id : cuentas) {
            resultado.put("album-" + id, sql.queryForList("SELECT * FROM album WHERE creado_por_id=? ORDER BY id_album", id));
            resultado.put("mascota-" + id, sql.queryForList("SELECT * FROM mascota WHERE propietario_id=? ORDER BY id_mascota", id));
            resultado.put("auditoria-" + id, sql.queryForList("SELECT * FROM log_auditoria WHERE actor_id=? ORDER BY id_log", id));
            resultado.put("pendientes-" + id, sql.queryForList("SELECT * FROM evento_auditoria_pendiente WHERE actor_id=? ORDER BY id_evento", id));
        }
        resultado.put("relaciones", sql.queryForList("SELECT * FROM album_mascota WHERE id_album=? ORDER BY id_album_mascota", album.getIdAlbum()));
        resultado.put("fotos", sql.queryForList("SELECT * FROM foto WHERE album_id=? ORDER BY id_foto", album.getIdAlbum()));
        return resultado;
    }
}
