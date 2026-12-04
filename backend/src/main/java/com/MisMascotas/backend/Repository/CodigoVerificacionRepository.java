package com.MisMascotas.backend.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.time.Instant;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.MisMascotas.backend.Entity.CodigoVerificacion;

public interface CodigoVerificacionRepository extends JpaRepository<CodigoVerificacion, UUID> {
    Optional<CodigoVerificacion> findFirstByUsuario_IdUsuarioAndUsadoFalseOrderByCreadoEnDesc(UUID usuarioId);

    List<CodigoVerificacion> findByUsuario_IdUsuarioAndUsadoFalse(UUID usuarioId);

    List<CodigoVerificacion> findTop4ByUsuario_IdUsuarioOrderByCreadoEnDescOrdenEmisionDesc(UUID usuarioId);

    @Modifying(flushAutomatically = true)
    @Query("""
        update CodigoVerificacion c set c.usado = true, c.verificadoEn = :ahora
        where c.idCodigo = :id and c.usuario.idUsuario = :usuarioId
          and c.codigo = :codigo and c.usado = false and c.expiraEn > :ahora
        """)
    int consumirSiDisponible(@Param("id") UUID id, @Param("usuarioId") UUID usuarioId,
            @Param("codigo") String codigo, @Param("ahora") Instant ahora);

    @Modifying(flushAutomatically = true)
    @Query("""
        update CodigoVerificacion c set c.intentosVerificacion = c.intentosVerificacion + 1
        where c.idCodigo = :id and c.usuario.idUsuario = :usuarioId
          and c.usado = false and c.expiraEn > :ahora and c.intentosVerificacion < :limite
        """)
    int reservarIntento(@Param("id") UUID id, @Param("usuarioId") UUID usuarioId,
            @Param("ahora") Instant ahora, @Param("limite") int limite);

    @Query("""
        select c.intentosVerificacion from CodigoVerificacion c
        where c.idCodigo = :id and c.usuario.idUsuario = :usuarioId
          and c.usado = false and c.expiraEn > :ahora
        """)
    Optional<Integer> consultarIntentosDeCodigoDisponible(@Param("id") UUID id,
            @Param("usuarioId") UUID usuarioId, @Param("ahora") Instant ahora);

    @Modifying(flushAutomatically = true)
    @Query("update CodigoVerificacion c set c.usado = true where c.usuario.idUsuario = :usuarioId and c.usado = false")
    int invalidarDisponibles(@Param("usuarioId") UUID usuarioId);
}
