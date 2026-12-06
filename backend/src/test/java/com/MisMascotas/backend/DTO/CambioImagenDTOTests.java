package com.MisMascotas.backend.DTO;

import static org.assertj.core.api.Assertions.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** Valida el JSON real, incluyendo null y claves ajenas aunque valgan null. */
class CambioImagenDTOTests {
    private final JsonMapper json = JsonMapper.builder().build();

    @ParameterizedTest
    @ValueSource(strings = {
        "{\"tipo\":\"avatar\",\"avatarId\":\"gato-gris\"}",
        "{\"tipo\":\"foto\",\"url\":\"https://ejemplo.test/a.png\"}",
        "{\"tipo\":\"quitar\"}"
    })
    void aceptaLasTresIntenciones(String fragmento) {
        var pedido = leer("\"cambioImagen\":" + fragmento);
        assertThat(pedido.cambioImagen()).isNotNull();
        assertThat(pedido.fotoPerfilInformada()).isFalse();
        assertThat(pedido.fotoPerfil()).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "null", "[]", "false", "123", "\"avatar\"", "{}",
        "{\"tipo\":null}", "{\"tipo\":1}", "{\"tipo\":\"otro\"}",
        "{\"tipo\":\"avatar\"}",
        "{\"tipo\":\"avatar\",\"avatarId\":null}",
        "{\"tipo\":\"avatar\",\"avatarId\":1}",
        "{\"tipo\":\"avatar\",\"avatarId\":\" \"}",
        "{\"tipo\":\"avatar\",\"avatarId\":\"gato-gris\",\"url\":null}",
        "{\"tipo\":\"avatar\",\"avatarId\":\"gato-gris\",\"extra\":false}",
        "{\"tipo\":\"foto\"}",
        "{\"tipo\":\"foto\",\"url\":null}",
        "{\"tipo\":\"foto\",\"url\":true}",
        "{\"tipo\":\"foto\",\"url\":\" \"}",
        "{\"tipo\":\"foto\",\"url\":\"https://ejemplo.test/a.png\",\"avatarId\":null}",
        "{\"tipo\":\"quitar\",\"avatarId\":null}",
        "{\"tipo\":\"quitar\",\"url\":null}"
    })
    void rechazaFormasInvalidas(String fragmento) {
        assertThatThrownBy(() -> leer("\"cambioImagen\":" + fragmento)).isInstanceOf(RuntimeException.class);
    }

    @ParameterizedTest
    @ValueSource(strings = { "null", "\"https://ejemplo.test/a.png\"" })
    void noCombinaElContratoNuevoConElHeredado(String foto) {
        assertThatThrownBy(() -> leer("\"fotoPerfil\":" + foto + ",\"cambioImagen\":{\"tipo\":\"quitar\"}"))
                .isInstanceOf(RuntimeException.class);
    }

    @Test void noAceptaAvatarEnLaRaizDelPedido() {
        assertThatThrownBy(() -> leer("\"avatarId\":\"gato-gris\""))
                .isInstanceOf(RuntimeException.class);
    }

    @Test void losMetadatosInternosNoPuedenCrearNiOcultarUnaIntencion() {
        var pedido = leer("\"cambioImagen\":{\"tipo\":\"avatar\",\"avatarId\":\"gato-gris\"},\"fotoPerfilInformada\":true");
        assertThat(pedido.fotoPerfilInformada()).isFalse();
        assertThat(pedido.cambioImagen().avatarId()).isEqualTo("gato-gris");
        assertThat(json.writeValueAsString(pedido)).doesNotContain("fotoPerfilInformada");
    }

    @Test void rechazaUnIdentificadorDemasiadoLargo() {
        assertThatThrownBy(() -> leer("\"cambioImagen\":{\"tipo\":\"avatar\",\"avatarId\":\"" + "a".repeat(65) + "\"}"))
                .isInstanceOf(RuntimeException.class);
    }

    private MascotaRequestDTO leer(String campos) {
        return json.readValue("{\"nombre\":\"Luna\",\"especie\":\"Gato\",\"fechaAproximada\":false," + campos + "}", MascotaRequestDTO.class);
    }
}
