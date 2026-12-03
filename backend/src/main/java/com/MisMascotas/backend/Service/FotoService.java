package com.MisMascotas.backend.Service;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.MisMascotas.backend.Audit.Auditable;
import com.MisMascotas.backend.DTO.FotoRequestDTO;
import com.MisMascotas.backend.DTO.FotoResponseDTO;
import com.MisMascotas.backend.Entity.Album;
import com.MisMascotas.backend.Entity.AlbumMascota;
import com.MisMascotas.backend.Entity.Foto;
import com.MisMascotas.backend.Entity.TipoAccionAuditoria;
import com.MisMascotas.backend.Entity.Usuario;
import com.MisMascotas.backend.Exception.RecursoNoEncontradoException;
import com.MisMascotas.backend.Repository.AlbumMascotaRepository;
import com.MisMascotas.backend.Repository.AlbumRepository;
import com.MisMascotas.backend.Repository.FotoRepository;

import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class FotoService {

    private final FotoRepository fotoRepository;
    private final AlbumRepository albumRepository;
    private final AlbumMascotaRepository albumMascotaRepository;
    private final AccesoMascotaService accesoMascotaService;
    private final PremiumService premiumService;
    private final EntityManager entityManager;

    @Auditable(entidad = "foto", accion = TipoAccionAuditoria.CREATE)
    @Transactional
    public FotoResponseDTO crear(UUID albumId, FotoRequestDTO request, UUID subidaPorId) {
        Album album = buscarAlbumActivo(albumId);
        UUID propietarioId = validarAccesoAlbum(album, subidaPorId);
        premiumService.exigirPremium(propietarioId);

        Usuario usuarioRef = subidaPorId != null ? entityManager.getReference(Usuario.class, subidaPorId) : null;

        Foto foto = Foto.builder()
                .album(album)
                .urlArchivo(request.urlArchivo())
                .formato(request.formato())
                .subidaPor(usuarioRef)
                .build();

        Foto guardada = fotoRepository.save(foto);

        return mapToResponse(guardada);
    }

    @Transactional(readOnly = true)
    public List<FotoResponseDTO> listarPorAlbum(UUID albumId, UUID usuarioAutenticadoId) {
        Album album = buscarAlbumActivo(albumId);
        validarAccesoAlbum(album, usuarioAutenticadoId, false);

        List<Foto> fotos = fotoRepository.findFotosActivasPorAlbum(albumId);
        return fotos.stream().map(this::mapToResponse).toList();
    }

    @Transactional(readOnly = true)
    public FotoResponseDTO obtenerPorId(UUID id, UUID usuarioAutenticadoId) {
        Foto foto = buscarFotoActiva(id);
        validarAccesoAlbum(foto.getAlbum(), usuarioAutenticadoId, false);
        return mapToResponse(foto);
    }

    /**
     * Uso exclusivo del aspecto de auditoria para capturar el estado anterior.
     * Los controllers deben usar la variante que recibe usuarioAutenticadoId.
     */
    @Deprecated
    @Transactional(readOnly = true)
    public FotoResponseDTO obtenerPorId(UUID id) {
        return mapToResponse(buscarFotoActiva(id));
    }

    @Auditable(entidad = "foto", accion = TipoAccionAuditoria.DELETE)
    @Transactional
    public void eliminar(UUID id, UUID usuarioAutenticadoId) {
        Foto foto = buscarFotoActiva(id);
        validarAccesoAlbum(foto.getAlbum(), usuarioAutenticadoId);

        foto.setFechaEliminacion(Instant.now());
        fotoRepository.save(foto);
    }

    private Album buscarAlbumActivo(UUID id) {
        return albumRepository.findByIdAlbumAndFechaEliminacionIsNull(id)
                .orElseThrow(() -> new RecursoNoEncontradoException("Album no encontrado con ID: " + id));
    }

    private Foto buscarFotoActiva(UUID id) {
        return fotoRepository.findByIdFotoAndFechaEliminacionIsNull(id)
                .orElseThrow(() -> new RecursoNoEncontradoException("Foto no encontrada con ID: " + id));
    }

    private UUID validarAccesoAlbum(Album album, UUID usuarioAutenticadoId) {
        return validarAccesoAlbum(album, usuarioAutenticadoId, true);
    }

    private UUID validarAccesoAlbum(Album album, UUID usuarioAutenticadoId, boolean escritura) {
        List<AlbumMascota> relaciones = albumMascotaRepository.findAllByAlbumIdActivos(album.getIdAlbum());
        if (relaciones.isEmpty()) {
            throw new RecursoNoEncontradoException("Album no encontrado con ID: " + album.getIdAlbum());
        }

        relaciones.forEach(rel -> {
            if (escritura) accesoMascotaService.verificarEscrituraMultimedia(rel.getMascota(), usuarioAutenticadoId);
            else accesoMascotaService.verificarLecturaMultimedia(rel.getMascota(), usuarioAutenticadoId);
        });
        return relaciones.getFirst().getMascota().getPropietario().getIdUsuario();
    }


    private FotoResponseDTO mapToResponse(Foto foto) {
        return new FotoResponseDTO(
                foto.getIdFoto(),
                foto.getAlbum().getIdAlbum(),
                foto.getUrlArchivo(),
                foto.getFormato(),
                foto.getSubidaPor() != null ? foto.getSubidaPor().getIdUsuario() : null,
                foto.getCreadoEn()
        );
    }
}
