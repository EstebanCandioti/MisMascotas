package com.MisMascotas.backend.DTO;

import java.util.Set;
import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonInclude;
import tools.jackson.databind.JsonNode;

/** Intención de cambio; no es un estado adicional de la entidad. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record CambioImagenDTO(String tipo, String avatarId, String url) {
    public CambioImagenDTO {
        if (tipo == null || !Set.of("avatar", "foto", "quitar").contains(tipo)) {
            throw new IllegalArgumentException("El tipo de cambio de imagen no es válido");
        }
        boolean valida = switch (tipo) {
            case "avatar" -> avatarId != null && !avatarId.isBlank() && avatarId.length() <= 64 && url == null;
            case "foto" -> url != null && !url.isBlank() && avatarId == null;
            case "quitar" -> avatarId == null && url == null;
            default -> false;
        };
        if (!valida) throw new IllegalArgumentException("Los campos no corresponden al tipo de cambio de imagen");
    }

    /** Valida las claves además de los valores: incluso un campo ajeno con null es contradictorio. */
    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    public static CambioImagenDTO desdeJson(JsonNode nodo) {
        if (nodo == null || !nodo.isObject() || !nodo.has("tipo") || !nodo.get("tipo").isTextual()) {
            throw new IllegalArgumentException("cambioImagen debe indicar un tipo válido");
        }
        String tipo = nodo.get("tipo").asText();
        return switch (tipo) {
            case "avatar" -> {
                exigirForma(nodo, "avatarId");
                yield new CambioImagenDTO(tipo, nodo.get("avatarId").asText(), null);
            }
            case "foto" -> {
                exigirForma(nodo, "url");
                yield new CambioImagenDTO(tipo, null, nodo.get("url").asText());
            }
            case "quitar" -> {
                if (nodo.size() != 1) throw new IllegalArgumentException("quitar no admite otros campos");
                yield new CambioImagenDTO(tipo, null, null);
            }
            default -> throw new IllegalArgumentException("Tipo de cambio de imagen desconocido");
        };
    }

    private static void exigirForma(JsonNode nodo, String campo) {
        if (nodo.size() != 2 || !nodo.has(campo) || !nodo.get(campo).isTextual()) {
            throw new IllegalArgumentException("El cambio de imagen requiere únicamente tipo y " + campo);
        }
    }
}
