package com.MisMascotas.backend.Controller;

import org.springframework.http.HttpHeaders;
import org.springframework.http.CacheControl;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.MisMascotas.backend.DTO.AuthResponseDTO;
import com.MisMascotas.backend.DTO.EstadoCodigoVerificacionResponseDTO;
import com.MisMascotas.backend.DTO.LoginRequestDTO;
import com.MisMascotas.backend.DTO.LoginResponseDTO;
import com.MisMascotas.backend.DTO.RefreshTokenRequestDTO;
import com.MisMascotas.backend.DTO.RegistroRequestDTO;
import com.MisMascotas.backend.DTO.VerificarCodigoRequestDTO;
import com.MisMascotas.backend.Service.AuthService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/register")
    public ResponseEntity<LoginResponseDTO> registrar(@Valid @RequestBody RegistroRequestDTO request) {
        return ResponseEntity.ok(authService.registrar(request));
    }

    @PostMapping("/login")
    public ResponseEntity<LoginResponseDTO> login(@Valid @RequestBody LoginRequestDTO request) {
        return ResponseEntity.ok(authService.autenticarCredenciales(request));
    }

    @PostMapping("/reenviar-codigo")
    public ResponseEntity<LoginResponseDTO> reenviarCodigo(
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorizationHeader) {
        return ResponseEntity.ok(authService.reenviarCodigo(extraerBearerToken(authorizationHeader)));
    }

    @GetMapping("/estado-codigo")
    public ResponseEntity<EstadoCodigoVerificacionResponseDTO> consultarEstadoCodigo(
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorizationHeader) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(authService.consultarEstadoCodigo(extraerBearerToken(authorizationHeader)));
    }

    @PostMapping("/verificar-codigo")
    public ResponseEntity<AuthResponseDTO> verificarCodigo(
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorizationHeader,
            @Valid @RequestBody VerificarCodigoRequestDTO request) {
        String tokenPreAuth = extraerBearerToken(authorizationHeader);
        return ResponseEntity.ok(authService.validarCodigoYCrearSesion(tokenPreAuth, request));
    }

    @PostMapping("/refresh")
    public ResponseEntity<AuthResponseDTO> refresh(@Valid @RequestBody RefreshTokenRequestDTO request) {
        return ResponseEntity.ok(authService.renovarSesion(request));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(@Valid @RequestBody RefreshTokenRequestDTO request) {
        authService.cerrarSesion(request);
        return ResponseEntity.noContent().build();
    }

    private String extraerBearerToken(String authorizationHeader) {
        if (authorizationHeader == null || !authorizationHeader.startsWith("Bearer ")
                || authorizationHeader.substring(7).isBlank()) {
            throw new BadCredentialsException("Token de verificacion invalido");
        }

        return authorizationHeader.substring(7);
    }
}
