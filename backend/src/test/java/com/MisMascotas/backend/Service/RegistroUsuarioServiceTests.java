package com.MisMascotas.backend.Service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import java.sql.SQLException;
import java.util.UUID;
import org.hibernate.exception.ConstraintViolationException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import com.MisMascotas.backend.DTO.RegistroRequestDTO;
import com.MisMascotas.backend.Entity.Usuario;
import com.MisMascotas.backend.Exception.EmailYaRegistradoException;
import com.MisMascotas.backend.Repository.UsuarioRepository;
import com.MisMascotas.backend.Security.JwtService;

class RegistroUsuarioServiceTests {
    private final UsuarioRepository usuarios = mock(UsuarioRepository.class);
    private final CodigoVerificacionService codigos = mock(CodigoVerificacionService.class);
    private final PasswordEncoder password = mock(PasswordEncoder.class);
    private final JwtService jwt = mock(JwtService.class);
    private final RefreshTokenService refresh = mock(RefreshTokenService.class);
    private final LogAuditoriaService auditoria = mock(LogAuditoriaService.class);
    private final VerificacionDosFactoresService verificacion = mock(VerificacionDosFactoresService.class);
    private final IntentosDosFactoresService intentos = mock(IntentosDosFactoresService.class);
    private final AuthService servicio = new AuthService(usuarios, codigos, password, jwt, refresh, auditoria, verificacion, intentos);
    private final RegistroRequestDTO solicitud = new RegistroRequestDTO("Prueba", "  PRUEBA@EXAMPLE.TEST  ", "ClaveQa2026");

    @Test void emailExistenteUsaLaExcepcionExplicitaSinEscrituras() {
        when(usuarios.existsByEmail("prueba@example.test")).thenReturn(true);
        assertThatThrownBy(() -> servicio.registrar(solicitud)).isInstanceOf(EmailYaRegistradoException.class)
                .hasMessage("El email ya esta registrado");
        verify(usuarios, never()).saveAndFlush(any());
        verifyNoInteractions(password, codigos, jwt, refresh, auditoria, verificacion, intentos);
    }

    @Test void restriccionDeEmailDuplicadoTambienUsaLaExcepcionExplicita() {
        var fallo = fallo("usuario_email_key", "23505");
        when(usuarios.saveAndFlush(any())).thenThrow(fallo);
        assertThatThrownBy(() -> servicio.registrar(solicitud)).isInstanceOf(EmailYaRegistradoException.class)
                .hasMessage("El email ya esta registrado");
        verifyNoInteractions(codigos, jwt, refresh, auditoria, verificacion, intentos);
    }

    @ParameterizedTest @CsvSource({"otra_restriccion,23505", "usuario_email_key,23502", "usuario_email_key,23514"})
    void otrosFallosNoSeConfundenConEmailDuplicado(String nombre, String estado) {
        var fallo = fallo(nombre, estado);
        when(usuarios.saveAndFlush(any())).thenThrow(fallo);
        assertThatThrownBy(() -> servicio.registrar(solicitud)).isSameAs(fallo);
        verifyNoInteractions(codigos, jwt, refresh, auditoria, verificacion, intentos);
    }

    @Test void textoDeExcepcionParecidoNoSeUsaParaClasificar() {
        var fallo = new DataIntegrityViolationException("El email ya esta registrado");
        when(usuarios.saveAndFlush(any())).thenThrow(fallo);
        assertThatThrownBy(() -> servicio.registrar(solicitud)).isSameAs(fallo);
        verifyNoInteractions(codigos, jwt, refresh, auditoria, verificacion, intentos);
    }

    @Test void registroValidoConservaElDesafioDeDosFactores() {
        when(password.encode("ClaveQa2026")).thenReturn("hash-de-prueba");
        when(usuarios.saveAndFlush(any())).thenAnswer(i -> {
            var cuenta = i.getArgument(0, Usuario.class); cuenta.setIdUsuario(UUID.randomUUID()); return cuenta;
        });
        when(jwt.generarTokenPreAuth(any())).thenReturn("preauth-de-prueba");
        when(codigos.generarParaUsuarioYObtenerEstado(any())).thenReturn(
                new com.MisMascotas.backend.DTO.EstadoCodigoVerificacionResponseDTO(7, 60L));
        var respuesta = servicio.registrar(solicitud);
        assertThat(respuesta.token()).isEqualTo("preauth-de-prueba");
        assertThat(respuesta.reenvioDisponibleEnSegundos()).isEqualTo(60L);
        assertThat(respuesta.intentosRestantes()).isEqualTo(7);
        verify(usuarios).saveAndFlush(argThat(u -> u.getEmail().equals("prueba@example.test")
                && u.getNombre().equals("Prueba") && u.getPasswordHash().equals("hash-de-prueba")));
        verify(codigos).generarParaUsuarioYObtenerEstado(any());
        verifyNoInteractions(refresh, verificacion, intentos);
    }

    private DataIntegrityViolationException fallo(String restriccion, String estado) {
        return new DataIntegrityViolationException("Fallo simulado", new ConstraintViolationException(
                "Restriccion simulada", new SQLException("Detalle privado", estado), restriccion));
    }
}
