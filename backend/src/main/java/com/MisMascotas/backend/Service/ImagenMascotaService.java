package com.MisMascotas.backend.Service;

import java.net.URI;
import java.util.Objects;
import java.util.UUID;
import org.springframework.stereotype.Service;
import com.MisMascotas.backend.DTO.CambioImagenDTO;
import com.MisMascotas.backend.DTO.MascotaRequestDTO;
import com.MisMascotas.backend.Entity.Mascota;
import com.MisMascotas.backend.Exception.ValidacionRequestException;
import lombok.RequiredArgsConstructor;

/** Resuelve ambos contratos antes de modificar la entidad y mantiene la exclusión de imágenes. */
@Service
@RequiredArgsConstructor
public class ImagenMascotaService {
    private final CatalogoAvatares catalogo;
    private final PremiumService premium;

    public EstadoImagen preparar(MascotaRequestDTO request, Mascota mascota, UUID propietarioId) {
        CambioImagenDTO cambio = request.cambioImagen();
        if (cambio == null) {
            if (!request.fotoPerfilInformada()) return new EstadoImagen(mascota.getAvatarId(), mascota.getFotoPerfil());
            // El null heredado retira solo la foto y conserva un avatar seleccionado en un cliente nuevo.
            if (request.fotoPerfil() == null) return new EstadoImagen(mascota.getAvatarId(), null);
            if (request.fotoPerfil().isBlank()) {
                throw new ValidacionRequestException("La URL de la foto no puede estar vacía");
            }
            cambio = new CambioImagenDTO("foto", null, request.fotoPerfil());
        }
        return switch (cambio.tipo()) {
            case "avatar" -> {
                catalogo.exigirAvatar(cambio.avatarId());
                yield new EstadoImagen(cambio.avatarId(), null);
            }
            case "foto" -> {
                if (!Objects.equals(cambio.url(), mascota.getFotoPerfil())) {
                    validarUrlNueva(cambio.url());
                    premium.exigirPremium(propietarioId);
                }
                yield new EstadoImagen(null, cambio.url());
            }
            case "quitar" -> new EstadoImagen(null, null);
            default -> throw new ValidacionRequestException("El tipo de cambio de imagen no es válido");
        };
    }

    private void validarUrlNueva(String url) {
        try {
            URI direccion = URI.create(url);
            if (url.length() > 255 || direccion.getHost() == null || direccion.getPort() > 65535
                    || !("https".equalsIgnoreCase(direccion.getScheme()) || "http".equalsIgnoreCase(direccion.getScheme()))) {
                throw new IllegalArgumentException();
            }
        } catch (IllegalArgumentException ex) {
            throw new ValidacionRequestException("La foto debe ser una URL HTTP o HTTPS válida de hasta 255 caracteres");
        }
    }

    public record EstadoImagen(String avatarId, String fotoPerfil) {
        public void aplicar(Mascota mascota) {
            mascota.setAvatarId(avatarId);
            mascota.setFotoPerfil(fotoPerfil);
        }
    }
}
