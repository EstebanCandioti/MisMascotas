package com.MisMascotas.backend.Controller;

import java.security.Principal;
import java.util.UUID;

import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import com.MisMascotas.backend.Exception.ValidacionRequestException;
import com.MisMascotas.backend.Service.ExportacionHistorialPdfService;
import com.MisMascotas.backend.Service.UsuarioAutenticadoService;

import lombok.RequiredArgsConstructor;

@RestController
@RequiredArgsConstructor
public class ExportacionHistorialPdfController {
    private final ExportacionHistorialPdfService exportacion;
    private final UsuarioAutenticadoService autenticado;

    @GetMapping("/mascotas/{mascotaId}/historial-clinico/pdf")
    public ResponseEntity<byte[]> exportar(@PathVariable String mascotaId, Principal principal) {
        UUID id;
        try {
            id = UUID.fromString(mascotaId);
            if (!id.toString().equalsIgnoreCase(mascotaId)) throw new IllegalArgumentException();
        } catch (IllegalArgumentException error) {
            throw new ValidacionRequestException("mascotaId: usá un UUID válido de mascota");
        }
        var documento = exportacion.exportar(id, autenticado.obtenerIdUsuario(principal));
        var disposicion = ContentDisposition.attachment().filename("historial-clinico-" + id + ".pdf").build();
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF).contentLength(documento.length)
                .cacheControl(CacheControl.noStore()).header(HttpHeaders.CONTENT_DISPOSITION, disposicion.toString())
                .body(documento);
    }
}
