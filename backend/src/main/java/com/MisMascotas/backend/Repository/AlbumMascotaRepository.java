package com.MisMascotas.backend.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import com.MisMascotas.backend.Entity.AlbumMascota;

@Repository
public interface AlbumMascotaRepository extends JpaRepository<AlbumMascota, UUID> {

    /** La lectura exige acceso a todas las asociaciones vigentes, incluso de mascotas eliminadas. */
    @Query("""
        select am from AlbumMascota am
        join fetch am.album album
        join fetch album.creadoPor
        join fetch am.mascota mascota
        join fetch mascota.propietario
        where am.fechaEliminacion is null and album.fechaEliminacion is null
          and not exists (
            select otra from AlbumMascota otra
            where otra.album = album and otra.fechaEliminacion is null
              and otra.mascota.propietario.idUsuario <> :actorId
              and not exists (
                select acceso from AccesoCompartido acceso
                where acceso.propietario = otra.mascota.propietario
                  and acceso.invitado.idUsuario = :actorId and acceso.activo = true
                  and acceso.propietario.activo = true and acceso.invitado.activo = true
              )
          )
        order by album.creadoEn desc, album.idAlbum
        """)
    List<AlbumMascota> findRelacionesDeAlbumesAccesibles(@Param("actorId") UUID actorId);

    // La asociación sigue vigente aunque la mascota tenga borrado lógico.
    // Las asociaciones eliminadas no conceden acceso ni aparecen en los listados.

    @Query("SELECT am FROM AlbumMascota am WHERE am.mascota.idMascota = :mascotaId AND am.fechaEliminacion IS NULL")
    List<AlbumMascota> findByMascotaIdActivos(@Param("mascotaId") UUID mascotaId);

    @Query("SELECT am FROM AlbumMascota am WHERE am.album.idAlbum = :albumId AND am.fechaEliminacion IS NULL")
    Optional<AlbumMascota> findByAlbumIdActivo(@Param("albumId") UUID albumId);

    @Query("SELECT am FROM AlbumMascota am WHERE am.album.idAlbum = :albumId AND am.fechaEliminacion IS NULL")
    List<AlbumMascota> findAllByAlbumIdActivos(@Param("albumId") UUID albumId);
}