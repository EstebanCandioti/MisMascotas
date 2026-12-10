package com.MisMascotas.backend.Service;

import com.MisMascotas.backend.Audit.Auditable;
import com.MisMascotas.backend.DTO.AlbumRequestDTO;
import com.MisMascotas.backend.DTO.AlbumResponseDTO;
import com.MisMascotas.backend.DTO.CrearAlbumRequestDTO;
import com.MisMascotas.backend.DTO.EditarAlbumRequestDTO;
import com.MisMascotas.backend.DTO.AlbumMascotaResponseDTO;
import com.MisMascotas.backend.Exception.ValidacionRequestException;
import com.MisMascotas.backend.Entity.Album;
import com.MisMascotas.backend.Entity.AlbumMascota;
import com.MisMascotas.backend.Entity.Foto;
import com.MisMascotas.backend.Entity.Mascota;
import com.MisMascotas.backend.Entity.TipoAccionAuditoria;
import com.MisMascotas.backend.Entity.Usuario;
import com.MisMascotas.backend.Exception.RecursoNoEncontradoException;
import com.MisMascotas.backend.Repository.AlbumMascotaRepository;
import com.MisMascotas.backend.Repository.AlbumRepository;
import com.MisMascotas.backend.Repository.FotoRepository;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.stream.Collectors;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AlbumService {

    private final AlbumRepository albumRepository;
    private final AlbumMascotaRepository albumMascotaRepository;
    private final FotoRepository fotoRepository;
    private final AccesoMascotaService accesoMascotaService;
    private final PremiumService premiumService;
    private final EntityManager entityManager;

    @Auditable(entidad = "album", accion = TipoAccionAuditoria.CREATE)
    @Transactional
    public AlbumResponseDTO crear(AlbumRequestDTO request, UUID creadoPorId) {
        return crearMultiple(new CrearAlbumRequestDTO(request.nombre(), request.descripcion(),
                List.of(request.mascotaId())), creadoPorId);
    }

    @Auditable(entidad = "album", accion = TipoAccionAuditoria.CREATE)
    @Transactional
    public AlbumResponseDTO crearMultiple(CrearAlbumRequestDTO request, UUID actorId) {
        var ids = request.mascotaIds();
        if (ids == null || ids.isEmpty() || ids.stream().anyMatch(java.util.Objects::isNull))
            throw new ValidacionRequestException("Selecciona al menos una mascota y usa identificadores validos");
        if (new java.util.HashSet<>(ids).size() != ids.size())
            throw new ValidacionRequestException("No se puede repetir una mascota en el album");
        // Se valida el conjunto completo antes de insertar cualquier fila.
        var mascotas = ids.stream().sorted(Comparator.comparing(UUID::toString))
                .map(id -> accesoMascotaService.verificarAccesoParaEdicion(id, actorId)).toList();
        premiumService.exigirPremium(actorId);
        Usuario usuarioRef = entityManager.getReference(Usuario.class, actorId);
        Album guardado = albumRepository.save(Album.builder().creadoPor(usuarioRef)
                .nombre(request.nombre()).descripcion(request.descripcion()).build());
        albumMascotaRepository.saveAll(mascotas.stream().map(mascota ->
                AlbumMascota.builder().album(guardado).mascota(mascota).build()).toList());
        Mascota principal = mascotas.stream().min(Comparator.comparing(Mascota::getIdMascota)).orElseThrow();
        return mapToResponse(guardado, principal, 0, mascotas);
    }

    @Transactional(readOnly = true)
    public List<AlbumResponseDTO> listarAccesibles(UUID actorId) {
        var relaciones = albumMascotaRepository.findRelacionesDeAlbumesAccesibles(actorId);
        // La misma elección por UUID se usa en el detalle, sin depender del orden de las filas.
        var agrupadas = relaciones.stream().collect(Collectors.groupingBy(
                rel -> rel.getAlbum().getIdAlbum(), LinkedHashMap::new, Collectors.toList()));
        if (agrupadas.isEmpty()) return List.of();
        var cantidades = fotoRepository.contarFotosActivasPorAlbumes(List.copyOf(agrupadas.keySet()))
                .stream().collect(Collectors.toMap(FotoRepository.ConteoFotosAlbum::getAlbumId,
                        conteo -> Math.toIntExact(conteo.getCantidad())));
        return agrupadas.entrySet().stream().map(entrada -> {
            var mascotas = entrada.getValue().stream().map(AlbumMascota::getMascota).toList();
            var principal = mascotas.stream().min(Comparator.comparing(Mascota::getIdMascota)).orElseThrow();
            return mapToResponse(entrada.getValue().getFirst().getAlbum(), principal,
                    cantidades.getOrDefault(entrada.getKey(), 0), mascotas);
        }).toList();
    }

    @Transactional(readOnly = true)
    public List<AlbumResponseDTO> listarPorMascota(UUID mascotaId, UUID usuarioAutenticadoId) {
        accesoMascotaService.verificarLecturaMultimedia(mascotaId, usuarioAutenticadoId);

        List<AlbumMascota> relaciones = albumMascotaRepository.findByMascotaIdActivos(mascotaId);

        return relaciones.stream()
                .filter(rel -> rel.getAlbum().getFechaEliminacion() == null)
                .map(rel -> {
                    Album album = rel.getAlbum();
                    validarAccesoAlbum(album, usuarioAutenticadoId, false);
                    int fotosCount = fotoRepository.countFotosActivasPorAlbum(album.getIdAlbum());
                    return mapToResponse(album, rel.getMascota(), fotosCount);
                })
                .toList();
    }

    @Transactional(readOnly = true)
    public AlbumResponseDTO obtenerPorId(UUID id, UUID usuarioAutenticadoId) {
        Album album = buscarAlbumActivo(id);
        validarAccesoAlbum(album, usuarioAutenticadoId, false);
        return mapToResponse(album, obtenerMascotaPrincipal(id), fotoRepository.countFotosActivasPorAlbum(id));
    }

    /**
     * Uso exclusivo del aspecto de auditoria para capturar el estado anterior.
     * Los controllers deben usar la variante que recibe usuarioAutenticadoId.
     */
    @Deprecated
    @Transactional(readOnly = true)
    public AlbumResponseDTO obtenerPorId(UUID id) {
        Album album = buscarAlbumActivo(id);
        return mapToResponse(album, obtenerMascotaPrincipal(id), fotoRepository.countFotosActivasPorAlbum(id));
    }

    @Auditable(entidad = "album", accion = TipoAccionAuditoria.UPDATE)
    @Transactional
    public AlbumResponseDTO editarTexto(UUID id, EditarAlbumRequestDTO request, UUID actorId) {
        return editar(id, new AlbumRequestDTO(request.nombre(), request.descripcion(), null), actorId);
    }

    @Auditable(entidad = "album", accion = TipoAccionAuditoria.UPDATE)
    @Transactional
    public AlbumResponseDTO editar(UUID id, AlbumRequestDTO request, UUID usuarioAutenticadoId) {
        Album album = buscarAlbumActivo(id);
        UUID propietarioId = validarAccesoAlbum(album, usuarioAutenticadoId);
        premiumService.exigirPremium(propietarioId);

        album.setNombre(request.nombre());
        album.setDescripcion(request.descripcion());

        Album actualizado = albumRepository.save(album);
        return mapToResponse(actualizado, obtenerMascotaPrincipal(id), fotoRepository.countFotosActivasPorAlbum(id));
    }

    @Auditable(entidad = "album", accion = TipoAccionAuditoria.DELETE)
    @Transactional
    public void eliminar(UUID id, UUID usuarioAutenticadoId) {
        Album album = buscarAlbumActivo(id);
        validarAccesoAlbum(album, usuarioAutenticadoId);

        Instant ahora = Instant.now();
        album.setFechaEliminacion(ahora);
        albumRepository.save(album);

        albumMascotaRepository.findAllByAlbumIdActivos(id)
                .forEach(rel -> {
                    rel.setFechaEliminacion(ahora);
                    albumMascotaRepository.save(rel);
                });

        List<Foto> fotos = fotoRepository.findFotosActivasPorAlbum(id);
        for (Foto foto : fotos) {
            foto.setFechaEliminacion(ahora);
            fotoRepository.save(foto);
        }
    }

    private Album buscarAlbumActivo(UUID id) {
        return albumRepository.findByIdAlbumAndFechaEliminacionIsNull(id)
                .orElseThrow(() -> new RecursoNoEncontradoException("Album no encontrado con ID: " + id));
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
        // El propietario puede eliminar aunque su cobertura haya vencido.
        return relaciones.getFirst().getMascota().getPropietario().getIdUsuario();
    }


    private Mascota obtenerMascotaPrincipal(UUID albumId) {
        return albumMascotaRepository.findAllByAlbumIdActivos(albumId).stream()
                .map(AlbumMascota::getMascota)
                .min(Comparator.comparing(Mascota::getIdMascota))
                .orElse(null);
    }

    private AlbumResponseDTO mapToResponse(Album album, Mascota mascota, int cantidadFotos) {
        var mascotas = albumMascotaRepository.findAllByAlbumIdActivos(album.getIdAlbum()).stream()
                .map(AlbumMascota::getMascota).toList();
        return mapToResponse(album, mascota, cantidadFotos, mascotas);
    }

    private AlbumResponseDTO mapToResponse(Album album, Mascota mascota, int cantidadFotos, List<Mascota> mascotas) {
        return new AlbumResponseDTO(
                album.getIdAlbum(),
                album.getNombre(),
                album.getDescripcion(),
                mascota != null ? mascota.getIdMascota() : null,
                album.getCreadoPor() != null ? album.getCreadoPor().getIdUsuario() : null,
                album.getCreadoEn(),
                cantidadFotos,
                mascota != null ? mascota.getNombre() : null,
                mascota != null && mascota.getFechaEliminacion() != null,
                mascota != null ? mascota.getPropietario().getIdUsuario() : null,
                mascotas.stream().sorted(Comparator.comparing(m -> m.getIdMascota().toString()))
                        .map(m -> new AlbumMascotaResponseDTO(m.getIdMascota(), m.getNombre(),
                                m.getFechaEliminacion() != null)).toList()
        );
    }
}
