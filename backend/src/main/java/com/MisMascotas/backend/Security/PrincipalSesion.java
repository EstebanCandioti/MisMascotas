package com.MisMascotas.backend.Security;

import java.util.UUID;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;

/** Identidad y generación de la credencial comprobadas por el filtro; no vienen del cuerpo HTTP. */
public final class PrincipalSesion extends User {
    private static final long serialVersionUID = 1L;
    private final UUID idUsuario;
    private final long versionSesion;

    public PrincipalSesion(UserDetails detalles, UUID idUsuario, long versionSesion) {
        super(detalles.getUsername(), detalles.getPassword(), detalles.isEnabled(), detalles.isAccountNonExpired(),
                detalles.isCredentialsNonExpired(), detalles.isAccountNonLocked(), detalles.getAuthorities());
        this.idUsuario = idUsuario;
        this.versionSesion = versionSesion;
    }
    public UUID getIdUsuario() { return idUsuario; }
    public long getVersionSesion() { return versionSesion; }
}
