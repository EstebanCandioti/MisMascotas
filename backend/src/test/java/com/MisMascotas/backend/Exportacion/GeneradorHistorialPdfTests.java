package com.MisMascotas.backend.Exportacion;

import static org.assertj.core.api.Assertions.*;

import java.math.BigDecimal;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.text.TextPosition;
import org.junit.jupiter.api.Test;

import com.MisMascotas.backend.DTO.HistorialClinicoPdfDTO;
import com.MisMascotas.backend.DTO.HistorialClinicoPdfDTO.Evento;

class GeneradorHistorialPdfTests {
    final GeneradorHistorialPdf generador = new GeneradorHistorialPdf();
    final Instant fecha = Instant.parse("2026-11-28T02:30:00Z");

    @Test void documentoRealConTildesDatosClinicosYFechaArgentinaSinIdentidadesNiImagenes() throws Exception {
        var datos = new HistorialClinicoPdfDTO("Luna Álvarez", fecha, List.of(
                new Evento("MEDICACION", fecha, "Antibiótico", "2 ml cada 12 horas", null,
                        null, null, "Vía oral. Control: mañana.\nSegunda línea."),
                new Evento("PESO", fecha, null, null, new BigDecimal("12.30"), null, null, null)));
        try (var pdf = Loader.loadPDF(generador.generar(datos))) {
            var texto = new PDFTextStripper().getText(pdf);
            assertThat(texto).contains("Historial clínico", "Luna Álvarez", "Generado: 27/11/2026", "27/11/2026", "MEDICACIÓN", "Antibiótico",
                    "2 ml cada 12 horas", "12.30 kg", "mañana", "Segunda línea", "Página 1 de 1", "MisMascotas App")
                    .doesNotContain("null", "23:30");
            assertThat(pdf.getDocumentInformation().getAuthor()).isNull();
            for (var pagina : pdf.getPages()) assertThat(pagina.getResources().getXObjectNames()).isEmpty();
            Files.createDirectories(Path.of("target/pdf-muestras"));
            Files.write(Path.of("target/pdf-muestras/historial-corto.pdf"), generador.generar(datos));
        }
    }

    @Test void historialExtensoIncluyeTodosLosRegistrosPaginasYTextoSinEspacios() throws Exception {
        var eventos = new ArrayList<Evento>();
        for (int i = 1; i <= 26; i++) eventos.add(new Evento("CONSULTA_VETERINARIA", fecha,
                "Control " + i, null, null, "Revisión clínica general",
                "Sin novedades", "Registro-" + String.format("%02d", i) + " " + "Seguimiento clínico y evolución. ".repeat(8)));
        eventos.add(new Evento("VACUNA", fecha, "Texto extenso sin espacios", null, null, null, null, "x".repeat(350)));
        eventos.add(new Evento("PESO", fecha.minusSeconds(86400), "Control de peso inicial", null, new BigDecimal("12.30"), null, null, "Peso de referencia."));
        eventos.add(new Evento("VACUNA", fecha.minusSeconds(2 * 86400), "Refuerzo antirrábico", null, null, null, null, "Próximo control según indicación."));
        eventos.add(new Evento("MEDICACION", fecha.minusSeconds(3 * 86400), "Antibiótico de control", "2 ml cada 12 horas", null, null, null, "Tratamiento completo."));
        eventos.add(new Evento("PESO", fecha.minusSeconds(4 * 86400), "Control de peso anterior", null, new BigDecimal("11.90"), null, null, "Evolución favorable."));
        eventos.add(new Evento("VACUNA", fecha.minusSeconds(5 * 86400), "Vacuna anterior", null, null, null, null, "Sin reacciones."));
        var bytes = generador.generar(new HistorialClinicoPdfDTO("Luna", fecha, eventos));
        try (var pdf = Loader.loadPDF(bytes)) {
            assertThat(pdf.getNumberOfPages()).isGreaterThan(1);
            var texto = new PDFTextStripper().getText(pdf);
            for (int i = 1; i <= 26; i++) assertThat(texto).containsOnlyOnce("Registro-" + String.format("%02d", i));
            assertThat(texto.replaceAll("\\s", "")).contains("x".repeat(350));
            var paginas = new ArrayList<String>();
            for (int i = 1; i <= pdf.getNumberOfPages(); i++) {
                var pagina = new PDFTextStripper();
                pagina.setStartPage(i);
                pagina.setEndPage(i);
                var textoPagina = pagina.getText(pdf);
                assertThat(textoPagina).contains("MisMascotas App", "Generado: 27/11/2026", "Página " + i + " de " + pdf.getNumberOfPages());
                paginas.add(textoPagina);
            }
            assertThat(eventos).hasSizeGreaterThanOrEqualTo(30);
            for (var evento : eventos) {
                var nombre = Pattern.compile(Pattern.quote(evento.nombre()) + "(?![\\p{L}\\p{N}])");
                var ubicacion = paginas.stream().filter(p -> nombre.matcher(p).find()).toList();
                assertThat(ubicacion).as("Registro completo en una página: " + evento.nombre()).hasSize(1);
                assertThat(ubicacion.getFirst().replaceAll("\\s", ""))
                        .contains(evento.observaciones().replaceAll("\\s", ""));
            }
        }
        Files.createDirectories(Path.of("target/pdf-muestras"));
        Files.write(Path.of("target/pdf-muestras/historial-extenso.pdf"), bytes);
    }

    @Test void simbolosSinGlifoNoRompenLaExportacionYConservanSuCodigoUnicode() throws Exception {
        var evento = new Evento("VACUNA", fecha, "Vacuna 🩺", null, null, null, null, "Temperatura 38 °C");
        try (var pdf = Loader.loadPDF(generador.generar(new HistorialClinicoPdfDTO("Luna", fecha, List.of(evento))))) {
            assertThat(new PDFTextStripper().getText(pdf)).contains("[U+1FA7A]", "38 °C");
        }
    }

    @Test void nombreDeCienCaracteresSeEnvuelveCompletoSinDesbordar() throws Exception {
        var nombre = "Luna María de los Ángeles del Valle y la Sierra de los Aromos del Jardín de la Casa del Bosque Verde";
        assertThat(nombre).hasSize(100);
        var evento = new Evento("VACUNA", fecha, "Control de prueba", null, null, null, null, "Registro completo.");
        var bytes = generador.generar(new HistorialClinicoPdfDTO(nombre, fecha, List.of(evento)));
        try (var pdf = Loader.loadPDF(bytes)) {
            assertThat(pdf.getNumberOfPages()).isEqualTo(1);
            var lector = new Posiciones();
            lector.getText(pdf);
            var caracteres = lector.caracteres.stream().filter(t -> Math.abs(t.getFontSizeInPt() - 17) < 0.01).toList();
            assertThat(juntar(caracteres).replaceAll("\\s", "")).isEqualTo(nombre.replaceAll("\\s", ""));
            var etiqueta = lector.caracteres.stream().filter(t -> Math.abs(t.getFontSize() - 9) < 0.01
                    && t.getYDirAdj() < caracteres.getFirst().getYDirAdj()).toList();
            assertThat(juntar(etiqueta)).isEqualTo("MASCOTA");
            assertThat(caracteres.stream().map(TextPosition::getYDirAdj).distinct().count()).isGreaterThanOrEqualTo(2);
            for (var t : caracteres) {
                assertThat(t.getXDirAdj()).isGreaterThanOrEqualTo(0);
                assertThat(t.getXDirAdj() + t.getWidthDirAdj()).isLessThanOrEqualTo(pdf.getPage(0).getMediaBox().getWidth());
                assertThat(t.getYDirAdj()).isBetween(0f, pdf.getPage(0).getMediaBox().getHeight());
            }
        }
        Files.createDirectories(Path.of("target/pdf-muestras"));
        Files.write(Path.of("target/pdf-muestras/historial-nombre-largo.pdf"), bytes);
    }

    @Test void observacionesDe255CaracteresSeConservanDentroDeSuColumna() throws Exception {
        var prefijo = "Se registró un control clínico completo de la mascota y su evolución durante las últimas semanas. "
                + "Se revisaron los antecedentes, la alimentación, la hidratación y la actividad diaria. "
                + "Se documentaron las observaciones del examen y los comentarios del seguimiento. ";
        var cierre = "Fin de observaciones.";
        var observaciones = prefijo.substring(0, 255 - cierre.length()) + cierre;
        assertThat(observaciones).hasSize(255);
        var evento = new Evento("VACUNA", fecha, "Control de prueba", null, null, null, null, observaciones);
        var bytes = generador.generar(new HistorialClinicoPdfDTO("Luna", fecha, List.of(evento)));
        try (var pdf = Loader.loadPDF(bytes)) {
            assertThat(pdf.getNumberOfPages()).isEqualTo(1);
            var lector = new Posiciones();
            lector.getText(pdf);
            var etiquetas = lector.caracteres.stream().filter(t -> Math.abs(t.getFontSizeInPt() - 9) < 0.01).toList();
            int inicio = juntar(etiquetas).indexOf("Observaciones");
            assertThat(inicio).isGreaterThanOrEqualTo(0);
            var etiqueta = etiquetas.subList(inicio, inicio + "Observaciones".length());
            float y = etiqueta.getFirst().getYDirAdj();
            var valor = lector.caracteres.stream().filter(t -> Math.abs(t.getFontSize() - 10.5) < 0.01
                    && t.getYDirAdj() >= y - 0.1).toList();
            assertThat(juntar(valor).replaceAll("\\s", "")).isEqualTo(observaciones.replaceAll("\\s", ""));
            assertThat(valor.stream().map(TextPosition::getYDirAdj).distinct().count()).isGreaterThanOrEqualTo(3);
            float inicioValor = valor.getFirst().getXDirAdj();
            float finEtiqueta = etiqueta.getLast().getXDirAdj() + etiqueta.getLast().getWidthDirAdj();
            assertThat(inicioValor).isGreaterThan(finEtiqueta);
            for (var t : valor) {
                assertThat(t.getXDirAdj()).isGreaterThanOrEqualTo(inicioValor - 0.1f);
                assertThat(t.getXDirAdj() + t.getWidthDirAdj()).isLessThanOrEqualTo(pdf.getPage(0).getMediaBox().getWidth());
            }
        }
        Files.createDirectories(Path.of("target/pdf-muestras"));
        Files.write(Path.of("target/pdf-muestras/historial-observaciones-largas.pdf"), bytes);
    }

    private static String juntar(List<TextPosition> caracteres) {
        return caracteres.stream().map(TextPosition::getUnicode).collect(Collectors.joining());
    }

    private static final class Posiciones extends PDFTextStripper {
        final List<TextPosition> caracteres = new ArrayList<>();
        Posiciones() throws IOException { super(); }
        @Override protected void processTextPosition(TextPosition posicion) {
            caracteres.add(posicion);
            super.processTextPosition(posicion);
        }
    }

    @Test void soloUnRegistroMayorQueA4SeDivideYConservaTodosSusSegmentos() throws Exception {
        var segmentos = new ArrayList<String>();
        for (int i = 0; i < 240; i++) segmentos.add("Segmento-" + String.format("%03d", i) + " revisión clínica completa.");
        var evento = new Evento("CONSULTA_VETERINARIA", fecha, "Consulta excepcionalmente extensa", null, null,
                String.join(" ", segmentos), "Sin novedades", "Fin del registro extenso.");
        var bytes = generador.generar(new HistorialClinicoPdfDTO("Luna", fecha, List.of(evento)));
        try (var pdf = Loader.loadPDF(bytes)) {
            assertThat(pdf.getNumberOfPages()).isGreaterThan(1);
            var texto = new PDFTextStripper().getText(pdf);
            assertThat(texto).contains("Continuación del registro", "Fin del registro extenso.");
            for (int i = 0; i < 240; i++) assertThat(texto).containsOnlyOnce("Segmento-" + String.format("%03d", i));
        }
        Files.createDirectories(Path.of("target/pdf-muestras"));
        Files.write(Path.of("target/pdf-muestras/historial-registro-extenso.pdf"), bytes);
    }
}

