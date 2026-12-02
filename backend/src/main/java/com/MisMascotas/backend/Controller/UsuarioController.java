package com.MisMascotas.backend.Controller;

import java.security.Principal;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.web.bind.annotation.DeleteMapping;
import com.MisMascotas.backend.Security.PrincipalSesion;
import com.MisMascotas.backend.Service.DesactivacionCuentaPropiaService;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.MisMascotas.backend.DTO.UsuarioResponseDTO;
import com.MisMascotas.backend.Service.UsuarioService;

@RestController
@RequestMapping("/usuario")
public class UsuarioController {

    private final UsuarioService usuarioService;

    private final DesactivacionCuentaPropiaService desactivacion;

    public UsuarioController(UsuarioService usuarioService, DesactivacionCuentaPropiaService desactivacion) {
        this.usuarioService = usuarioService;
        this.desactivacion = desactivacion;
    }

    @DeleteMapping("/me")
    public ResponseEntity<Void> desactivar(@AuthenticationPrincipal PrincipalSesion sesion) {
        if (sesion == null) throw new BadCredentialsException("Credenciales invalidas");
        desactivacion.desactivar(sesion.getIdUsuario(), sesion.getVersionSesion());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/me")
    public ResponseEntity<UsuarioResponseDTO> obtenerPerfil(Principal principal) {
        return ResponseEntity.ok(usuarioService.obtenerPerfilAutenticado(principal));
    }
}
