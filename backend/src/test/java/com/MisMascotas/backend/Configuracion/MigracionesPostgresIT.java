package com.MisMascotas.backend.Configuracion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/** Cada caso crea y elimina únicamente su propia base en PostgreSQL temporal de CI. */
@EnabledIfEnvironmentVariable(named = "RUN_POSTGRES_MIGRACIONES_IT", matches = "true")
class MigracionesPostgresIT {
    private JdbcTemplate administrador;
    private JdbcTemplate sql;
    private String base;
    private String url;

    @BeforeEach
    void crearBaseAislada() {
        String principal = System.getenv("QA_COBRO_DB_URL");
        assertThat(principal).matches("jdbc:postgresql://127\\.0\\.0\\.1:[0-9]+/qa_notificaciones_mercado_pago");
        assertThat(System.getenv("QA_COBRO_DB_USERNAME")).isEqualTo("qa_ci");
        administrador = new JdbcTemplate(fuente(principal));
        base = "qa_flyway_" + UUID.randomUUID().toString().replace("-", "");
        assertThat(base).matches("qa_flyway_[0-9a-f]{32}");
        administrador.execute("CREATE DATABASE " + base);
        url = principal.substring(0, principal.lastIndexOf('/') + 1) + base;
        sql = new JdbcTemplate(fuente(url));
    }

    @AfterEach
    void retirarBaseAislada() {
        if (administrador != null && base != null) {
            assertThat(base).matches("qa_flyway_[0-9a-f]{32}");
            administrador.execute("DROP DATABASE " + base + " WITH (FORCE)");
        }
    }

    @Test
    void baseVaciaSeInicializaYReiniciarNoDuplicaCatalogoNiBorraDatos() throws Exception {
        migrar(false);
        assertThat(versionesExitosas()).isEqualTo(8);
        assertThat(sql.queryForObject("SELECT script FROM flyway_schema_history WHERE version='9'", String.class))
                .isEqualTo("B9__esquema_actual.sql");
        assertThat(sql.queryForObject("SELECT count(*) FROM estados", Integer.class)).isEqualTo(16);
        UUID usuario = usuario();
        String huella = huella();
        migrar(false);
        assertThat(versionesExitosas()).isEqualTo(8);
        assertThat(sql.queryForObject("SELECT count(*) FROM estados", Integer.class)).isEqualTo(16);
        assertThat(sql.queryForObject("SELECT nombre FROM usuario WHERE id_usuario = ?", String.class, usuario))
                .isEqualTo("Usuario conservado");
        assertThat(huella()).isEqualTo(huella);
        assertThat(sql.queryForObject("SELECT relrowsecurity FROM pg_class WHERE oid='public.notificacion_mercado_pago'::regclass", Boolean.class)).isTrue();
    }

    @Test
    void entregaAnteriorConservaCuentasMascotasEventosRecordatoriosYPagos() throws Exception {
        esquemaAnterior();
        sql.execute(recurso("db/qa/catalogo_qa_anterior.sql"));
        String datos = recurso("db/qa/datos_qa_anteriores.sql").replaceAll("(?m)^\\\\.*$", "");
        sql.execute("SET mismascotas.entorno = 'qa-web';\n" + datos);
        Map<String, String> antes = datosQa();
        UUID usuario = sql.queryForObject("SELECT id_usuario FROM usuario ORDER BY id_usuario LIMIT 1", UUID.class);
        UUID suscripcion = suscripcion(usuario, "remoto-preservado");
        UUID pago = UUID.randomUUID();
        sql.update("""
                INSERT INTO pago (id_pago,suscripcion_id,estado_id,id_transaccion_mercadopago,monto,fecha_pago,estado)
                VALUES (?,?,(SELECT id_estado FROM estados WHERE entidad='PAGO' AND nombre='APROBADO'),
                    'pago-preservado',4000,'2026-10-25T12:00:00Z','APROBADO')
                """, pago, suscripcion);
        migrar(true);
        assertThat(datosQa()).isEqualTo(antes);
        assertThat(sql.queryForObject("SELECT count(*) FROM usuario", Integer.class)).isEqualTo(6);
        assertThat(sql.queryForObject("SELECT count(*) FROM mascota", Integer.class)).isEqualTo(15);
        assertThat(sql.queryForObject("SELECT count(*) FROM evento_clinico", Integer.class)).isEqualTo(20);
        assertThat(sql.queryForObject("SELECT count(*) FROM recordatorio", Integer.class)).isEqualTo(15);
        assertThat(sql.queryForObject("SELECT id_transaccion_mercadopago FROM pago WHERE id_pago=?", String.class, pago))
                .isEqualTo("pago-preservado");
        assertThat(sql.queryForObject("SELECT fecha_vencimiento FROM suscripcion WHERE id_suscripcion=?", java.sql.Timestamp.class, suscripcion).toInstant())
                .isEqualTo(Instant.parse("2026-12-25T12:00:00Z"));
        assertThat(sql.queryForObject("SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('pago','suscripcion') AND column_name='estado'", Integer.class)).isZero();
        String actualizada = huella();
        migrar(true);
        assertThat(datosQa()).isEqualTo(antes);
        assertThat(huella()).isEqualTo(actualizada);
        // Una instalación vacía y una actualizada deben terminar con idéntica estructura.
        sql.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
        migrar(false);
        assertThat(huella()).isEqualTo(actualizada);
    }

    @Test
    void baseConEstructuraDesconocidaSeRechazaSinRegistrarBaseline() throws Exception {
        esquemaAnterior();
        sql.execute("ALTER TABLE usuario ADD COLUMN cambio_no_reconocido text");
        UUID id = usuario();
        assertThatThrownBy(() -> migrar(true)).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("no coincide");
        assertThat(existeHistorial()).isFalse();
        assertThat(sql.queryForObject("SELECT count(*) FROM usuario WHERE id_usuario=?", Integer.class, id)).isEqualTo(1);
    }

    @Test
    void unaBaseExistenteExigeHabilitarLaAdopcionExplicitamente() throws Exception {
        esquemaAnterior();
        assertThatThrownBy(() -> migrar(false)).isInstanceOf(FlywayException.class);
        assertThat(existeHistorial()).isFalse();
    }

    @Test
    void unEsquemaActualAplicadoManualmenteNoSeAsumeComoLaBaseAntigua() throws Exception {
        sql.execute(Files.readString(Path.of("../DB/01-init.sql")));
        assertThatThrownBy(() -> migrar(true)).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("no coincide");
        assertThat(existeHistorial()).isFalse();
    }

    @Test
    void idsRemotosDuplicadosDetienenLaMigracionYPermitenRetomarlaTrasCorregirlos() throws Exception {
        esquemaAnterior();
        sql.execute(recurso("db/qa/catalogo_qa_anterior.sql"));
        UUID id = usuario();
        suscripcion(id, "duplicado");
        UUID segunda = suscripcion(id, "duplicado");
        assertThatThrownBy(() -> migrar(true)).isInstanceOf(FlywayException.class)
                .hasMessageContaining("duplicados");
        assertThat(sql.queryForObject("SELECT count(*) FROM suscripcion", Integer.class)).isEqualTo(2);
        assertThat(sql.queryForObject("SELECT count(*) FROM pg_indexes WHERE schemaname='public' AND indexname='uq_suscripcion_id_mercadopago'", Integer.class)).isZero();
        assertThat(sql.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE version='5'", Integer.class)).isZero();
        sql.update("UPDATE suscripcion SET id_suscripcion_mercadopago='corregido' WHERE id_suscripcion=?", segunda);
        migrar(true);
        assertThat(sql.queryForObject("SELECT count(*) FROM suscripcion", Integer.class)).isEqualTo(2);
        assertThat(sql.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE version='9' AND success", Integer.class)).isEqualTo(1);
    }

    @Test
    void checksumInconsistenteSeRechazaSinRepararElHistorial() throws Exception {
        // Validar una migración versionada aplicada, no el snapshot inicial B9.
        esquemaAnterior();
        sql.execute(recurso("db/qa/catalogo_qa_anterior.sql"));
        migrar(true);
        sql.update("UPDATE flyway_schema_history SET checksum=checksum+1 WHERE version='9'");
        int modificado = sql.queryForObject("SELECT checksum FROM flyway_schema_history WHERE version='9'", Integer.class);
        assertThatThrownBy(() -> migrar(false)).isInstanceOf(FlywayException.class);
        assertThat(sql.queryForObject("SELECT checksum FROM flyway_schema_history WHERE version='9'", Integer.class)).isEqualTo(modificado);
    }

    @Test
    void baseActualInicializadaPorLaImagenRegistraElPuntoDePartidaYAplicaV10() throws Exception {
        sql.execute(recurso("db/migration/B9__esquema_actual.sql"));
        UUID id = usuario();
        String antes = huella();
        migrar(true);
        assertThat(sql.queryForObject("SELECT type FROM flyway_schema_history WHERE version='9'", String.class))
                .isEqualTo("BASELINE");
        assertThat(sql.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE version::int < 9", Integer.class)).isZero();
        assertThat(huella()).isNotEqualTo(antes);
        assertThat(sql.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE version='10' AND success", Integer.class)).isEqualTo(1);
        String actualizada = huella();
        assertThat(sql.queryForObject("SELECT nombre FROM usuario WHERE id_usuario=?", String.class, id)).isEqualTo("Usuario conservado");
        migrar(true);
        assertThat(huella()).isEqualTo(actualizada);
        assertThat(sql.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE version='9'", Integer.class)).isEqualTo(1);
    }

    @Test
    void baseActualConCambiosDesconocidosTampocoSeAdopta() throws Exception {
        sql.execute(recurso("db/migration/B9__esquema_actual.sql"));
        sql.execute("ALTER TABLE usuario ADD COLUMN cambio_no_reconocido text");
        assertThatThrownBy(() -> migrar(true)).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("no coincide");
        assertThat(existeHistorial()).isFalse();
    }

    @Test
    void unaActualizacionPosteriorSeAplicaSobreLaBaseSeedSinReiniciarla() throws Exception {
        sql.execute(recurso("db/migration/B9__esquema_actual.sql"));
        UUID id = usuario();
        Flyway futuro = Flyway.configure().dataSource(fuente(url)).defaultSchema("public")
                .cleanDisabled(true).locations("classpath:db/migration", "classpath:db/futuro").load();
        new MigracionesQaConfig().migracionVerificada(true).migrate(futuro);
        assertThat(sql.queryForObject("SELECT max(version::int) FROM flyway_schema_history WHERE success", Integer.class)).isEqualTo(999999);
        assertThat(sql.queryForObject("SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='usuario' AND column_name='detalle_qa_prueba'", Integer.class)).isEqualTo(1);
        assertThat(sql.queryForObject("SELECT nombre FROM usuario WHERE id_usuario=?", String.class, id)).isEqualTo("Usuario conservado");
    }

    @Test
    void v10ConservaVinculosNormalizaEmailsYCompletaSoloLosPlazosFaltantes() throws Exception {
        sql.execute(recurso("db/migration/B9__esquema_actual.sql"));
        var dueno = usuario(); var invitado = usuario();
        var invitacion = UUID.randomUUID(); var acceso = UUID.randomUUID();
        sql.update("""
                INSERT INTO invitacion(id_invitacion,propietario_id,email_invitado,perfil,estado_id,creado_en)
                VALUES (?,?,'  INVITADO@EXAMPLE.TEST  ','Familia',
                    (SELECT id_estado FROM estados WHERE entidad='INVITACION' AND nombre='PENDIENTE'),'2030-01-01T12:00:00Z')
                """, invitacion, dueno);
        sql.update("""
                INSERT INTO acceso_compartido(id_acceso,propietario_id,invitado_id,perfil,fecha_ingreso)
                VALUES (?,?,?,'Familia','2030-01-01T12:00:00Z')
                """, acceso, dueno, invitado);
        migrar(true);
        assertThat(sql.queryForObject("SELECT email_invitado FROM invitacion WHERE id_invitacion=?", String.class, invitacion))
                .isEqualTo("invitado@example.test");
        assertThat(sql.queryForObject("SELECT expira_en FROM invitacion WHERE id_invitacion=?", java.sql.Timestamp.class, invitacion).toInstant())
                .isEqualTo(Instant.parse("2030-01-03T12:00:00Z"));
        assertThat(sql.queryForObject("SELECT perfil FROM acceso_compartido WHERE id_acceso=?", String.class, acceso)).isEqualTo("Familia");
        assertThat(sql.queryForObject("SELECT count(*) FROM usuario", Integer.class)).isEqualTo(2);
        var despues = huella(); migrar(false);
        assertThat(huella()).isEqualTo(despues);
        assertThat(sql.queryForObject("SELECT count(*) FROM estados WHERE entidad='INVITACION' AND nombre='RECHAZADA'", Integer.class)).isEqualTo(1);
    }

    @Test
    void accesosDuplicadosDetienenV10SinBorrarDatosYPermitenRetomarla() throws Exception {
        sql.execute(recurso("db/migration/B9__esquema_actual.sql"));
        // Simula datos inconsistentes en una V9 ya registrada cuyo índice fue retirado manualmente.
        Flyway.configure().dataSource(fuente(url)).defaultSchema("public").baselineVersion("9").load().baseline();
        sql.execute("ALTER TABLE acceso_compartido DROP CONSTRAINT acceso_compartido_propietario_invitado_key");
        var dueno = usuario(); var invitado = usuario();
        var primero = UUID.randomUUID(); var segundo = UUID.randomUUID();
        for (var id : java.util.List.of(primero, segundo))
            sql.update("INSERT INTO acceso_compartido(id_acceso,propietario_id,invitado_id) VALUES (?,?,?)", id, dueno, invitado);
        assertThatThrownBy(() -> migrar(false)).isInstanceOf(FlywayException.class).hasMessageContaining("duplicados");
        assertThat(sql.queryForObject("SELECT count(*) FROM acceso_compartido", Integer.class)).isEqualTo(2);
        assertThat(sql.queryForObject("SELECT count(*) FROM estados WHERE entidad='INVITACION' AND nombre='RECHAZADA'", Integer.class)).isZero();
        assertThat(sql.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE version='10'", Integer.class)).isZero();
        sql.update("UPDATE acceso_compartido SET activo=false WHERE id_acceso=?", segundo);
        migrar(false);
        assertThat(sql.queryForObject("SELECT count(*) FROM acceso_compartido", Integer.class)).isEqualTo(2);
        assertThat(sql.queryForObject("SELECT count(*) FROM acceso_compartido WHERE activo", Integer.class)).isEqualTo(1);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"email", "plazo"})
    void invitacionesInvalidasDetienenLaMigracionSinCambiarElRegistro(String caso) throws Exception {
        sql.execute(recurso("db/migration/B9__esquema_actual.sql"));
        var id = UUID.randomUUID(); var dueno = usuario();
        String email = "email".equals(caso) ? "  " : "invitado@example.test";
        sql.update("""
                INSERT INTO invitacion(id_invitacion,propietario_id,email_invitado,estado_id,creado_en,expira_en)
                VALUES (?,?,?,(SELECT id_estado FROM estados WHERE entidad='INVITACION' AND nombre='PENDIENTE'),
                    '2030-01-01T12:00:00Z',?)
                """, id, dueno, email, "plazo".equals(caso) ? java.sql.Timestamp.from(Instant.parse("2030-01-01T12:00:00Z")) : null);
        assertThatThrownBy(() -> migrar(true)).isInstanceOf(FlywayException.class).hasMessageContaining("plazo invalido");
        assertThat(sql.queryForObject("SELECT email_invitado FROM invitacion WHERE id_invitacion=?", String.class, id)).isEqualTo(email);
        assertThat(sql.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE version='10'", Integer.class)).isZero();
    }

    @Test
    void v12ConservaConfirmacionesYProtegeLaIdentidadDeCadaOcurrencia() throws Exception {
        sql.execute(recurso("db/migration/B9__esquema_actual.sql"));
        sql.execute("SET mismascotas.entorno = 'qa-web';\n"
                + Files.readString(Path.of("../DB/qa/restablecer-seed.sql")).replaceAll("(?m)^\\\\.*$", ""));
        Flyway hastaV11 = Flyway.configure().dataSource(fuente(url)).defaultSchema("public")
                .locations("classpath:db/migration").target("11").load();
        new MigracionesQaConfig().migracionVerificada(true).migrate(hastaV11);
        var antes = sql.queryForObject("""
                SELECT jsonb_agg(to_jsonb(r) ORDER BY id_recordatorio)::text FROM recordatorio r
                """, String.class);

        migrar(false);
        assertThat(sql.queryForObject("""
                SELECT jsonb_agg(to_jsonb(r) - 'ultima_fecha_generada' ORDER BY id_recordatorio)::text
                FROM recordatorio r
                """, String.class)).isEqualTo(antes);
        assertThat(sql.queryForObject("SELECT count(*) FROM ocurrencia_recordatorio", Integer.class)).isZero();
        assertThat(sql.queryForObject("SELECT count(*) FROM recordatorio WHERE ultima_fecha_generada IS NOT NULL", Integer.class)).isZero();

        var serie = sql.queryForObject("""
                SELECT id_recordatorio FROM recordatorio
                WHERE modalidad='recurrente' AND fecha_fin IS NULL ORDER BY id_recordatorio LIMIT 1
                """, UUID.class);
        String alta = """
                INSERT INTO ocurrencia_recordatorio (id_ocurrencia, recordatorio_id, fecha_programada)
                VALUES (?, ?, '2030-05-02T15:00:00Z')
                """;
        sql.update(alta, UUID.randomUUID(), serie);
        assertThatThrownBy(() -> sql.update(alta, UUID.randomUUID(), serie))
                .isInstanceOf(org.springframework.dao.DuplicateKeyException.class);
        assertThatThrownBy(() -> sql.update("UPDATE ocurrencia_recordatorio SET confirmado_en=now() WHERE recordatorio_id=?", serie))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class)
                .hasMessageContaining("ck_ocurrencia_confirmacion_completa");

        // Con suficientes registros ajenos a las tandas, se justifica usar el índice parcial.
        sql.update("""
                INSERT INTO recordatorio (id_recordatorio, mascota_id, creado_por_id, titulo, tipo,
                    fecha_hora_inicio, modalidad, estado_id)
                SELECT gen_random_uuid(), r.mascota_id, r.creado_por_id, 'Control individual', r.tipo,
                    r.fecha_hora_inicio, 'unica', r.estado_id
                FROM recordatorio r CROSS JOIN generate_series(1, 5000) WHERE r.id_recordatorio=?
                """, serie);
        sql.update("UPDATE recordatorio SET ultima_fecha_generada=DATE '2030-05-02' WHERE id_recordatorio=?", serie);
        sql.execute("ANALYZE public.recordatorio");
        var plan = sql.queryForList("""
                EXPLAIN SELECT id_recordatorio FROM recordatorio
                WHERE fecha_fin IS NULL AND fecha_eliminacion IS NULL
                  AND modalidad IN ('recurrente','dias_semana')
                  AND ultima_fecha_generada IS NOT NULL AND ultima_fecha_generada <= DATE '2030-05-02'
                ORDER BY ultima_fecha_generada, id_recordatorio LIMIT 20
                """, String.class);
        assertThat(plan).anyMatch(linea -> linea.contains("ix_recordatorio_tanda_pendiente"));

        String seed = Files.readString(Path.of("../DB/qa/restablecer-seed.sql")).replaceAll("(?m)^\\\\.*$", "");
        sql.execute("SET mismascotas.entorno = 'qa-web';\n" + seed);
        assertThat(sql.queryForObject("SELECT count(*) FROM ocurrencia_recordatorio", Integer.class)).isZero();
        assertThat(sql.queryForObject("SELECT count(*) FROM recordatorio", Integer.class)).isEqualTo(15);
    }

    @Test
    void v13ConservaCodigosExistentesEInicializaLosIntentosEnCero() throws Exception {
        Flyway.configure().dataSource(fuente(url)).defaultSchema("public")
                .locations("classpath:db/migration").target("12").load().migrate();
        UUID actor = usuario();
        sql.update("""
                INSERT INTO codigo_verificacion(id_codigo,usuario_id,codigo,expira_en,usado)
                VALUES (?,?,'123456',now()+interval '10 minutes',false),
                       (?,?,'654321',now()-interval '10 minutes',true)
                """, UUID.randomUUID(), actor, UUID.randomUUID(), actor);
        String antes = sql.queryForObject("SELECT jsonb_agg(to_jsonb(c) ORDER BY id_codigo)::text FROM codigo_verificacion c", String.class);
        Flyway.configure().dataSource(fuente(url)).defaultSchema("public")
                .locations("classpath:db/migration").target("13").load().migrate();
        assertThat(sql.queryForObject("""
                SELECT jsonb_agg(to_jsonb(c)-'intentos_fallidos' ORDER BY id_codigo)::text
                FROM codigo_verificacion c
                """, String.class)).isEqualTo(antes);
        assertThat(sql.queryForObject("SELECT count(*) FROM codigo_verificacion WHERE intentos_fallidos=0", Integer.class)).isEqualTo(2);
        assertThatThrownBy(() -> sql.update("UPDATE codigo_verificacion SET intentos_fallidos=-1"))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        Flyway.configure().dataSource(fuente(url)).defaultSchema("public")
                .locations("classpath:db/migration").target("13").load().migrate();
        assertThat(sql.queryForObject("SELECT count(*) FROM codigo_verificacion", Integer.class)).isEqualTo(2);
    }

    @Test
    void v14ConservaContadoresHistoricosYDistingueVerificacionDeReemplazo() {
        Flyway.configure().dataSource(fuente(url)).defaultSchema("public")
                .locations("classpath:db/migration").target("13").load().migrate();
        UUID actor = usuario();
        UUID anterior = UUID.randomUUID(), reciente = UUID.randomUUID(), usado = UUID.randomUUID();
        sql.update("""
                INSERT INTO codigo_verificacion(id_codigo,usuario_id,codigo,creado_en,expira_en,usado,intentos_fallidos)
                VALUES (?,?,'111111',now()-interval '1 minute',now()+interval '10 minutes',false,8),
                       (?,?,'222222',now(),now()+interval '10 minutes',false,3),
                       (?,?,'333333',now()-interval '2 minutes',now(),true,1)
                """, anterior, actor, reciente, actor, usado, actor);
        Flyway.configure().dataSource(fuente(url)).defaultSchema("public")
                .locations("classpath:db/migration").load().migrate();
        assertThat(sql.queryForObject("SELECT count(*) FROM codigo_verificacion", Integer.class)).isEqualTo(3);
        assertThat(sql.queryForObject("SELECT intentos_verificacion FROM codigo_verificacion WHERE id_codigo=?", Integer.class, anterior)).isEqualTo(8);
        assertThat(sql.queryForObject("SELECT intentos_verificacion FROM codigo_verificacion WHERE id_codigo=?", Integer.class, reciente)).isEqualTo(3);
        assertThat(sql.queryForObject("SELECT count(*) FROM codigo_verificacion WHERE verificado_en IS NOT NULL", Integer.class)).isZero();
        assertThat(sql.queryForObject("SELECT id_codigo FROM codigo_verificacion WHERE usado=false", UUID.class)).isEqualTo(reciente);
        assertThat(sql.queryForObject("SELECT count(DISTINCT orden_emision) FROM codigo_verificacion", Integer.class)).isEqualTo(3);
        assertThatThrownBy(() -> sql.update("UPDATE codigo_verificacion SET intentos_verificacion=-1 WHERE id_codigo=?", reciente))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        assertThatThrownBy(() -> sql.update("UPDATE codigo_verificacion SET usado=false WHERE id_codigo=?", usado))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
    }

    @Test
    void seedQaAdmiteV10SinRetirarElNuevoEstado() throws Exception {
        migrar(false);
        String seed = Files.readString(Path.of("../DB/qa/restablecer-seed.sql")).replaceAll("(?m)^\\\\.*$", "");
        sql.execute("SET mismascotas.entorno = 'qa-web';\n" + seed);
        assertThat(sql.queryForObject("SELECT count(*) FROM usuario", Integer.class)).isEqualTo(6);
        assertThat(sql.queryForObject("SELECT count(*) FROM mascota", Integer.class)).isEqualTo(15);
        assertThat(sql.queryForObject("SELECT count(*) FROM estados", Integer.class)).isEqualTo(16);
        assertThat(sql.queryForObject("SELECT count(*) FROM estados WHERE entidad='INVITACION' AND nombre='RECHAZADA'", Integer.class)).isEqualTo(1);
    }

    @Test
    void v15InicializaVersionSinAlterarCuentasNiDatosRelacionados() throws Exception {
        Flyway.configure().dataSource(fuente(url)).defaultSchema("public")
                .locations("classpath:db/migration").target("14").load().migrate();
        String seed = Files.readString(Path.of("../DB/qa/restablecer-seed.sql")).replaceAll("(?m)^\\\\.*$", "");
        sql.execute("SET mismascotas.entorno = 'qa-web';\n" + seed);
        UUID actor = sql.queryForObject("SELECT id_usuario FROM usuario ORDER BY id_usuario LIMIT 1", UUID.class);
        sql.update("UPDATE usuario SET activo=false, es_premium=true WHERE id_usuario=?", actor);
        sql.update("""
                INSERT INTO codigo_verificacion(id_codigo,usuario_id,codigo,expira_en,usado,intentos_verificacion)
                VALUES (?,?,'123456',now()+interval '10 minutes',false,2)
                """, UUID.randomUUID(), actor);
        sql.update("""
                INSERT INTO refresh_token(id_refresh_token,usuario_id,token_hash,expira_en,revocado_en)
                VALUES (?,?,'hash-ficticio-activo',now()+interval '1 day',null),
                       (?,?,'hash-ficticio-revocado',now()+interval '1 day',now())
                """, UUID.randomUUID(), actor, UUID.randomUUID(), actor);
        var antes = datosQa();
        var codigos = sql.queryForList("SELECT * FROM codigo_verificacion ORDER BY id_codigo");
        var sesiones = sql.queryForList("SELECT * FROM refresh_token ORDER BY id_refresh_token");

        migrar(false);

        assertThat(datosQa()).isEqualTo(antes);
        assertThat(sql.queryForObject("SELECT count(*) FROM usuario", Integer.class)).isEqualTo(6);
        assertThat(sql.queryForObject("SELECT count(*) FROM usuario WHERE version_sesion=0", Integer.class)).isEqualTo(6);
        assertThat(sql.queryForList("SELECT * FROM codigo_verificacion ORDER BY id_codigo")).isEqualTo(codigos);
        assertThat(sql.queryForList("SELECT * FROM refresh_token ORDER BY id_refresh_token")).isEqualTo(sesiones);
        assertThat(sql.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE version='15' AND success", Integer.class))
                .isEqualTo(1);

        // Volver a iniciar no reinicializa las versiones que ya se hayan incrementado.
        sql.update("UPDATE usuario SET version_sesion=9 WHERE id_usuario=?", actor);
        migrar(false);
        assertThat(sql.queryForObject("SELECT version_sesion FROM usuario WHERE id_usuario=?", Long.class, actor)).isEqualTo(9L);
        assertThat(datosQa()).isEqualTo(antes);
    }

    @Test
    void v15EnBaseVaciaDaCeroALasAltasYPermiteVersionesBigint() throws Exception {
        migrar(false);
        UUID actor = usuario();
        assertThat(sql.queryForObject("SELECT version_sesion FROM usuario WHERE id_usuario=?", Long.class, actor)).isZero();
        assertThat(sql.queryForObject("""
                SELECT data_type FROM information_schema.columns
                WHERE table_schema='public' AND table_name='usuario' AND column_name='version_sesion'
                """, String.class)).isEqualTo("bigint");
        sql.update("UPDATE usuario SET version_sesion=3000000000 WHERE id_usuario=?", actor);
        assertThat(sql.queryForObject("SELECT version_sesion FROM usuario WHERE id_usuario=?", Long.class, actor))
                .isEqualTo(3_000_000_000L);
    }

    @Test
    void v15RechazaVersionNulaONegativaSinCambiarLaCuenta() throws Exception {
        migrar(false);
        UUID actor = usuario();
        var antes = sql.queryForMap("SELECT * FROM usuario WHERE id_usuario=?", actor);
        assertThatThrownBy(() -> sql.update("UPDATE usuario SET version_sesion=null WHERE id_usuario=?", actor))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        assertThatThrownBy(() -> sql.update("UPDATE usuario SET version_sesion=-1 WHERE id_usuario=?", actor))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class)
                .hasMessageContaining("ck_usuario_version_sesion_no_negativa");
        assertThat(sql.queryForMap("SELECT * FROM usuario WHERE id_usuario=?", actor)).isEqualTo(antes);
    }

    @Test
    void v16DesdeV15ConservaLaFotoYNoReasignaElAvatarAlReiniciar() throws Exception {
        Flyway.configure().dataSource(fuente(url)).defaultSchema("public")
                .locations("classpath:db/migration").target("15").load().migrate();
        UUID actor = usuario(); UUID mascota = UUID.randomUUID();
        sql.update("INSERT INTO mascota(id_mascota,propietario_id,nombre,especie,foto_perfil) VALUES (?,?,'Luna','Gato','https://example.test/previa.png')", mascota, actor);
        var antes = sql.queryForObject("SELECT to_jsonb(m)::text FROM mascota m WHERE id_mascota=?", String.class, mascota);
        migrar(false);
        assertThat(sql.queryForObject("SELECT (to_jsonb(m)-'avatar_id')::text FROM mascota m WHERE id_mascota=?", String.class, mascota)).isEqualTo(antes);
        assertThat(sql.queryForObject("SELECT avatar_id FROM mascota WHERE id_mascota=?", String.class, mascota)).isNull();
        assertThat(sql.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE version='16' AND success", Integer.class)).isEqualTo(1);
        sql.update("UPDATE mascota SET avatar_id='gato-gris', foto_perfil=null WHERE id_mascota=?", mascota);
        var elegida = sql.queryForMap("SELECT * FROM mascota WHERE id_mascota=?", mascota);
        migrar(false);
        assertThat(sql.queryForMap("SELECT * FROM mascota WHERE id_mascota=?", mascota)).isEqualTo(elegida);
        assertThat(sql.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE version='16' AND success", Integer.class)).isEqualTo(1);
    }

    @Test
    void v16RestringeLongitudYExclusionSinImpedirQuitarImagenes() throws Exception {
        migrar(false);
        UUID actor = usuario(); UUID mascota = UUID.randomUUID();
        sql.update("INSERT INTO mascota(id_mascota,propietario_id,nombre,especie) VALUES (?,?,'Luna','Gato')", mascota, actor);
        var sinImagen = sql.queryForMap("SELECT * FROM mascota WHERE id_mascota=?", mascota);
        assertThatThrownBy(() -> sql.update("UPDATE mascota SET avatar_id=? WHERE id_mascota=?", "a".repeat(65), mascota))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        assertThat(sql.queryForMap("SELECT * FROM mascota WHERE id_mascota=?", mascota)).isEqualTo(sinImagen);
        sql.update("UPDATE mascota SET avatar_id='gato-gris' WHERE id_mascota=?", mascota);
        var avatar = sql.queryForMap("SELECT * FROM mascota WHERE id_mascota=?", mascota);
        assertThatThrownBy(() -> sql.update("UPDATE mascota SET foto_perfil='https://example.test/foto.png' WHERE id_mascota=?", mascota))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class)
                .hasMessageContaining("ck_mascota_imagen_exclusiva");
        assertThat(sql.queryForMap("SELECT * FROM mascota WHERE id_mascota=?", mascota)).isEqualTo(avatar);
        sql.update("UPDATE mascota SET avatar_id=null, foto_perfil='https://example.test/foto.png' WHERE id_mascota=?", mascota);
        sql.update("UPDATE mascota SET avatar_id=null, foto_perfil=null WHERE id_mascota=?", mascota);
        assertThat(sql.queryForMap("SELECT * FROM mascota WHERE id_mascota=?", mascota)).isEqualTo(sinImagen);
    }

    private void migrar(boolean adoptar) throws IOException {
        Flyway flyway = Flyway.configure().dataSource(fuente(url)).defaultSchema("public")
                .cleanDisabled(true).locations("classpath:db/migration").load();
        new MigracionesQaConfig().migracionVerificada(adoptar).migrate(flyway);
    }

    private DriverManagerDataSource fuente(String conexion) {
        return new DriverManagerDataSource(conexion, System.getenv("QA_COBRO_DB_USERNAME"),
                System.getenv("QA_COBRO_DB_PASSWORD"));
    }

    private void esquemaAnterior() throws IOException {
        sql.execute(recurso("db/migration/V1__esquema_base_qa.sql"));
    }

    private UUID usuario() {
        UUID id = UUID.randomUUID();
        sql.update("INSERT INTO usuario(id_usuario,nombre,email,password_hash) VALUES (?,'Usuario conservado',?,'hash-ficticio')", id, id + "@example.test");
        return id;
    }

    private UUID suscripcion(UUID usuario, String remoto) {
        UUID id = UUID.randomUUID();
        sql.update("""
                INSERT INTO suscripcion(id_suscripcion,usuario_id,tipo_plan,estado_id,estado,id_suscripcion_mercadopago,fecha_vencimiento)
                VALUES (?,?,'PREMIUM_MENSUAL',(SELECT id_estado FROM estados WHERE entidad='SUSCRIPCION' AND nombre='ACTIVA'),
                    'ACTIVA',?,'2026-12-25T12:00:00Z')
                """, id, usuario, remoto);
        return id;
    }

    private Map<String, String> datosQa() {
        Map<String, String> datos = new LinkedHashMap<>();
        for (var tabla : Map.of("usuario", "id_usuario", "mascota", "id_mascota",
                "evento_clinico", "id_evento", "recordatorio", "id_recordatorio").entrySet()) {
            // Las columnas nuevas se verifican en sus casos de migración específicos.
            String fila = switch (tabla.getKey()) {
                case "recordatorio" -> "to_jsonb(t) - 'ultima_fecha_generada'";
                case "usuario" -> "to_jsonb(t) - 'version_sesion'";
                case "mascota" -> "to_jsonb(t) - 'avatar_id'";
                default -> "to_jsonb(t)";
            };
            datos.put(tabla.getKey(), sql.queryForObject("SELECT jsonb_agg(" + fila + " ORDER BY "
                    + tabla.getValue() + ")::text FROM " + tabla.getKey() + " t", String.class));
        }
        return datos;
    }

    private int versionesExitosas() {
        return sql.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE success AND version IS NOT NULL AND type <> 'BASELINE'", Integer.class);
    }

    private boolean existeHistorial() {
        return Boolean.TRUE.equals(sql.queryForObject("SELECT to_regclass('public.flyway_schema_history') IS NOT NULL", Boolean.class));
    }

    private String huella() throws IOException {
        return sql.queryForObject(recurso("db/qa/huella_esquema.sql"), String.class);
    }

    private String recurso(String nombre) throws IOException {
        return new ClassPathResource(nombre).getContentAsString(StandardCharsets.UTF_8);
    }
}
