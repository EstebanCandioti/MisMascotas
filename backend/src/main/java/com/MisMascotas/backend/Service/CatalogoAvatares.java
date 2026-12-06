package com.MisMascotas.backend.Service;

import java.io.IOException;
import java.util.HashSet;
import java.util.Set;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;
import com.MisMascotas.backend.Exception.ValidacionRequestException;

/** IDs estables del catálogo gratuito; no recibe rutas ni recursos del cliente. */
@Component
public class CatalogoAvatares {
    private final Set<String> identificadores;

    public CatalogoAvatares(JsonMapper json) throws IOException {
        var ids = new HashSet<String>();
        try (var entrada = new ClassPathResource("catalogos/avatares-mascotas.json").getInputStream()) {
            var catalogo = json.readTree(entrada);
            if (!catalogo.isArray() || catalogo.isEmpty()) throw new IllegalStateException("El catálogo de avatares está vacío");
            for (var avatar : catalogo) {
                var id = avatar.get("id");
                var nombre = avatar.get("nombre");
                if (id == null || !id.isTextual() || id.asText().isBlank() || id.asText().length() > 64
                        || nombre == null || !nombre.isTextual() || nombre.asText().isBlank()
                        || !ids.add(id.asText())) {
                    throw new IllegalStateException("El catálogo de avatares tiene una entrada inválida o repetida");
                }
            }
        }
        identificadores = Set.copyOf(ids);
    }

    public void exigirAvatar(String id) {
        if (!identificadores.contains(id)) {
            throw new ValidacionRequestException("El avatar elegido no pertenece al catálogo disponible");
        }
    }
}
