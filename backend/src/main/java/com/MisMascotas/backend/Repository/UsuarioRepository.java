package com.MisMascotas.backend.Repository;

import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.MisMascotas.backend.Entity.Usuario;

import jakarta.persistence.LockModeType;

public interface UsuarioRepository extends JpaRepository<Usuario, UUID> {
    Usuario findByEmail(String email);
    boolean existsByEmail(String email);

    @Modifying(flushAutomatically = true)
    @Query("""
            update Usuario u set u.activo = false, u.versionSesion = u.versionSesion + 1
            where u.idUsuario = :usuarioId and u.activo = true and u.versionSesion = :versionSesion
            """)
    int desactivarSiVersionVigente(@Param("usuarioId") UUID usuarioId, @Param("versionSesion") long versionSesion);

    boolean existsByIdUsuarioAndActivoTrueAndVersionSesion(UUID idUsuario, long versionSesion);

    Optional<Usuario> findByIdUsuarioAndEmailAndActivoTrueAndVersionSesion(
            UUID idUsuario, String email, long versionSesion);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from Usuario u where u.idUsuario = :usuarioId and u.activo = true")
    Optional<Usuario> findActivoPorIdConBloqueo(@Param("usuarioId") UUID usuarioId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from Usuario u where u.idUsuario = :usuarioId")
    Optional<Usuario> findByIdConBloqueo(@Param("usuarioId") UUID usuarioId);

    /** El predicado se comprueba en PostgreSQL aunque JPA ya tenga una copia de la cuenta en memoria. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from Usuario u where u.idUsuario = :usuarioId and u.activo = true and u.versionSesion = :versionSesion")
    Optional<Usuario> findActivoPorIdYVersionConBloqueo(@Param("usuarioId") UUID usuarioId,
            @Param("versionSesion") long versionSesion);
}
