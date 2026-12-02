package com.MisMascotas.backend.Service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import jakarta.persistence.EntityManager;
import com.MisMascotas.backend.Entity.*;
import com.MisMascotas.backend.Exception.*;
import com.MisMascotas.backend.Repository.*;

class EstadoRecordatorioServiceTests {
    private final RecordatorioRepository registros = mock(RecordatorioRepository.class);
    private final OcurrenciaRecordatorioRepository ocurrencias = mock(OcurrenciaRecordatorioRepository.class);
    private final EstadoRepository estados = mock(EstadoRepository.class);
    private final AccesoMascotaService permisos = mock(AccesoMascotaService.class);
    private final EntityManager entidades = mock(EntityManager.class);
    private final Instant ahora = Instant.parse("2030-01-02T15:00:00Z");
    private final RecordatorioService servicio = new RecordatorioService(registros, ocurrencias, estados, permisos,
            entidades, Clock.fixed(ahora, ZoneOffset.UTC));
    private final UUID actor = UUID.randomUUID();
    private Recordatorio registro;

    @BeforeEach void preparar() {
        var mascota = new Mascota(); mascota.setIdMascota(UUID.randomUUID());
        var usuario = new Usuario(); usuario.setIdUsuario(actor);
        registro = new Recordatorio(); registro.setIdRecordatorio(UUID.randomUUID()); registro.setMascota(mascota);
        registro.setCreadoPor(usuario); registro.setModalidad("unica"); registro.setFechaHoraInicio(ahora);
        registro.setEstado(estado("ACTIVO"));
        when(registros.findByIdRecordatorioAndFechaEliminacionIsNull(registro.getIdRecordatorio())).thenReturn(Optional.of(registro));
        when(registros.saveAndFlush(any())).thenAnswer(i -> i.getArgument(0));
        when(registros.save(any())).thenAnswer(i -> i.getArgument(0));
        when(entidades.getReference(Usuario.class, actor)).thenReturn(usuario);
    }

    @ParameterizedTest @NullAndEmptySource @ValueSource(strings = {"PAUSADO", "DESCONOCIDO", "   ", "ACTIVOO"})
    void entradaDesconocidaNoConsultaCatalogoNiBloqueaNiEscribe(String entrada) {
        var previo = registro.getEstado();
        assertThatThrownBy(() -> servicio.cambiarEstado(registro.getIdRecordatorio(), entrada, actor, null))
                .isInstanceOf(ValidacionRequestException.class)
                .hasMessage("nuevoEstado: El estado debe ser ACTIVO, INACTIVO o COMPLETADO");
        verifyNoInteractions(estados, ocurrencias);
        verify(entidades, never()).refresh(any(), any(jakarta.persistence.LockModeType.class));
        verify(registros, never()).save(any()); verify(registros, never()).saveAndFlush(any());
        assertThat(registro.getEstado()).isSameAs(previo);
        assertThat(registro.getConfirmadoEn()).isNull();
    }

    @ParameterizedTest @CsvSource({"' activo ',ACTIVO", "' inactivo ',INACTIVO", "' completado ',COMPLETADO"})
    void estadoValidoConservaNormalizacionYOperacion(String entrada, String esperado) {
        when(estados.findByEntidadAndNombre("RECORDATORIO", esperado)).thenReturn(Optional.of(estado(esperado)));
        var respuesta = servicio.cambiarEstado(registro.getIdRecordatorio(), entrada, actor, null);
        assertThat(respuesta.estado()).isEqualTo(esperado);
        verify(estados).findByEntidadAndNombre("RECORDATORIO", esperado);
        if (esperado.equals("COMPLETADO")) {
            assertThat(respuesta.confirmadoPorId()).isEqualTo(actor);
            assertThat(respuesta.confirmadoEn()).isEqualTo(ahora);
        }
    }

    @ParameterizedTest @ValueSource(strings = {"ACTIVO", "INACTIVO", "COMPLETADO"})
    void estadoValidoAusenteSigueSiendoUnFalloDeConfiguracion(String entrada) {
        assertThatThrownBy(() -> servicio.cambiarEstado(registro.getIdRecordatorio(), entrada, actor, null))
                .isInstanceOf(EstadoNoConfiguradoException.class);
        verify(estados).findByEntidadAndNombre("RECORDATORIO", entrada);
        verify(registros, never()).save(any()); verify(registros, never()).saveAndFlush(any());
    }

    @Test void rechazoDePermisosConservaPrecedencia() {
        doThrow(new AccesoDenegadoException("Sin permiso")).when(permisos).verificarGestionSalud(registro.getMascota(), actor);
        assertThatThrownBy(() -> servicio.cambiarEstado(registro.getIdRecordatorio(), "PAUSADO", actor, null))
                .isInstanceOf(AccesoDenegadoException.class);
        verifyNoInteractions(estados);
    }

    private Estado estado(String nombre) {
        var estado = new Estado(); estado.setEntidad("RECORDATORIO"); estado.setNombre(nombre); return estado;
    }
}
