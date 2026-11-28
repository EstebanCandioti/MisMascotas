package com.MisMascotas.backend.Exportacion;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.text.Normalizer;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.GregorianCalendar;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.apache.pdfbox.io.IOUtils;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.PDPageContentStream.AppendMode;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.pdfbox.pdmodel.graphics.state.RenderingMode;
import org.springframework.stereotype.Component;
import com.MisMascotas.backend.DTO.HistorialClinicoPdfDTO;
import com.MisMascotas.backend.DTO.HistorialClinicoPdfDTO.Evento;

/** Genera en memoria el historial, sin imágenes, archivos temporales ni solicitudes de red. */
@Component
public class GeneradorHistorialPdf {
    private static final ZoneId ZONA = ZoneId.of("America/Argentina/Buenos_Aires");
    private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("dd/MM/yyyy", Locale.forLanguageTag("es-AR")).withZone(ZONA);
    private record Texto(float tamano, Color color, boolean negrita, float espaciado) {}

    /** Paleta, tipografía y distancias en puntos PDF. No modifican los datos. */
    private static final class Estilos {
        // Mismo --violet (#7955F8) que el tema del frontend web.
        static final Color ACENTO = new Color(121, 85, 248);
        static final Color NEGRO = new Color(28, 28, 28);
        static final Color GRIS = new Color(102, 102, 102);
        static final Color SEPARADOR = new Color(187, 192, 194);
        static final Texto MARCA = new Texto(8.5f, GRIS, false, 1.8f);
        static final Texto TITULO = new Texto(26, ACENTO, true, 0);
        static final Texto MASCOTA = new Texto(17, NEGRO, true, 0);
        static final Texto META = new Texto(9, GRIS, false, 0);
        static final Texto FECHA_EVENTO = new Texto(11, NEGRO, true, 0);
        static final Texto TIPO = new Texto(8.5f, ACENTO, true, 0.8f);
        static final Texto ETIQUETA = new Texto(9, GRIS, false, 0);
        static final Texto ETIQUETA_MASCOTA = new Texto(ETIQUETA.tamano(), ETIQUETA.color(), false, MARCA.espaciado());
        static final Texto VALOR = new Texto(10.5f, NEGRO, false, 0);
        static final Texto PIE = new Texto(8, GRIS, false, 0);
        static final float MARGEN = 48;
        static final float MARGEN_SUPERIOR = 44;
        static final float LIMITE_INFERIOR = 66;
        static final float ANCHO = PDRectangle.A4.getWidth() - 2 * MARGEN;
        static final float COLUMNA_VALOR = 104;
        static final float ANCHO_TIPO = 270;
        static final float MARCA_A_TITULO = 28;
        static final float TITULO_A_LINEA = 17;
        static final float LINEA_A_NOMBRE = 33;
        static final float LINEA_NOMBRE = 22;
        static final float NOMBRE_A_META = 2;
        static final float META_A_REGISTROS = 34;
        static final float LINEA_CABECERA_EVENTO = 16;
        static final float LINEA_A_DETALLES = 19;
        static final float LINEA_DETALLE = 15;
        static final float ENTRE_CAMPOS = 6;
        static final float ANTES_SEPARADOR = 6;
        static final float ENTRE_REGISTROS = 27;
        static final float LINEA_CONTINUACION = 16;
        static final float Y_PIE = 28;
        static final float GROSOR_CABECERA = 2.2f;
        static final float GROSOR_SEPARADOR = 0.65f;
        static final float GROSOR_NEGRITA = 0.35f;
    }

    public byte[] generar(HistorialClinicoPdfDTO datos) {
        try (var documento = new PDDocument(IOUtils.createMemoryOnlyStreamCache());
                var entrada = GeneradorHistorialPdf.class.getResourceAsStream("/org/apache/pdfbox/resources/ttf/LiberationSans-Regular.ttf");
                var salida = new ByteArrayOutputStream()) {
            if (entrada == null) throw new IOException("No se encontró la fuente del documento");
            var fuente = PDType0Font.load(documento, entrada);
            var info = documento.getDocumentInformation();
            info.setTitle("Historial clínico de " + datos.nombreMascota());
            info.setCreator("MisMascotas");
            info.setCreationDate(GregorianCalendar.from(datos.generadoEn().atZone(ZONA)));
            try (var escritor = new Escritor(documento, fuente, datos)) {
                for (var evento : datos.eventos()) escritor.registro(evento);
            }
            dibujarPies(documento, fuente, datos);
            documento.save(salida);
            return salida.toByteArray();
        } catch (IOException error) {
            throw new IllegalStateException("No se pudo generar el historial clínico en PDF", error);
        }
    }

    private static void dibujarPies(PDDocument documento, PDFont fuente, HistorialClinicoPdfDTO datos) throws IOException {
        int numero = 0;
        for (var pagina : documento.getPages()) {
            try (var pie = new PDPageContentStream(documento, pagina, AppendMode.APPEND, true, true)) {
                var paginacion = "Página " + (++numero) + " de " + documento.getNumberOfPages();
                var generacion = "Generado: " + FECHA.format(datos.generadoEn());
                escribir(pie, fuente, "MisMascotas App", Estilos.MARGEN, Estilos.Y_PIE, Estilos.PIE);
                escribir(pie, fuente, generacion, (pagina.getMediaBox().getWidth() - ancho(fuente, generacion, Estilos.PIE)) / 2,
                        Estilos.Y_PIE, Estilos.PIE);
                escribir(pie, fuente, paginacion, pagina.getMediaBox().getWidth() - Estilos.MARGEN - ancho(fuente, paginacion, Estilos.PIE),
                        Estilos.Y_PIE, Estilos.PIE);
            }
        }
    }

    private static void escribir(PDPageContentStream contenido, PDFont fuente, String texto,
            float x, float y, Texto estilo) throws IOException {
        contenido.setNonStrokingColor(estilo.color());
        contenido.setStrokingColor(estilo.color());
        contenido.setLineWidth(Estilos.GROSOR_NEGRITA);
        contenido.beginText();
        contenido.setFont(fuente, estilo.tamano());
        contenido.setCharacterSpacing(estilo.espaciado());
        // El contorno refuerza la fuente embebida sin agregar archivos de fuentes.
        contenido.setRenderingMode(estilo.negrita() ? RenderingMode.FILL_STROKE : RenderingMode.FILL);
        contenido.newLineAtOffset(x, y);
        contenido.showText(texto);
        contenido.endText();
    }

    private static float ancho(PDFont fuente, String texto, Texto estilo) throws IOException {
        return fuente.getStringWidth(texto) * estilo.tamano() / 1000
                + Math.max(0, texto.codePointCount(0, texto.length()) - 1) * estilo.espaciado();
    }

    private static String tipo(String tipo) {
        return switch (tipo) {
            case "VACUNA" -> "VACUNA";
            case "MEDICACION" -> "MEDICACIÓN";
            case "CONSULTA_VETERINARIA" -> "CONSULTA VETERINARIA";
            case "PESO" -> "PESO";
            default -> tipo.toUpperCase(Locale.ROOT);
        };
    }

    private record Campo(String etiqueta, List<String> lineas) {}
    private record Bloque(String fecha, List<String> tipo, List<Campo> campos, float alto) {}

    private static final class Escritor implements AutoCloseable {
        private final PDDocument documento;
        private final PDFont fuente;
        private final HistorialClinicoPdfDTO datos;
        private final Map<Integer, Float> anchos = new HashMap<>();
        private final List<String> nombre;
        private final float altoEncabezado;
        private PDPageContentStream contenido;
        private float y;

        Escritor(PDDocument documento, PDFont fuente, HistorialClinicoPdfDTO datos) throws IOException {
            this.documento = documento;
            this.fuente = fuente;
            this.datos = datos;
            nombre = envolver(datos.nombreMascota(), Estilos.MASCOTA, Estilos.ANCHO);
            altoEncabezado = Estilos.MARGEN_SUPERIOR + Estilos.MARCA_A_TITULO + Estilos.TITULO_A_LINEA
                    + Estilos.LINEA_A_NOMBRE + (nombre.size() + 1) * Estilos.LINEA_NOMBRE
                    + Estilos.NOMBRE_A_META + Estilos.META_A_REGISTROS;
        }

        private void nuevaPagina() throws IOException {
            if (contenido != null) contenido.close();
            documento.addPage(new PDPage(PDRectangle.A4));
            contenido = new PDPageContentStream(documento, documento.getPage(documento.getNumberOfPages() - 1));
            y = PDRectangle.A4.getHeight() - Estilos.MARGEN_SUPERIOR;
            texto("MISMASCOTAS", Estilos.MARGEN, y, Estilos.MARCA);
            y -= Estilos.MARCA_A_TITULO;
            texto("Historial clínico", Estilos.MARGEN, y, Estilos.TITULO);
            y -= Estilos.TITULO_A_LINEA;
            linea(y, Estilos.NEGRO, Estilos.GROSOR_CABECERA);
            y -= Estilos.LINEA_A_NOMBRE;
            texto("MASCOTA", Estilos.MARGEN, y, Estilos.ETIQUETA_MASCOTA);
            y -= Estilos.LINEA_NOMBRE;
            for (var parte : nombre) {
                texto(parte, Estilos.MARGEN, y, Estilos.MASCOTA);
                y -= Estilos.LINEA_NOMBRE;
            }
            y -= Estilos.NOMBRE_A_META;
            texto("Generado: " + FECHA.format(datos.generadoEn()) + "     Registros clínicos: " + datos.eventos().size(),
                    Estilos.MARGEN, y, Estilos.META);
            y -= Estilos.META_A_REGISTROS;
        }

        void registro(Evento evento) throws IOException {
            var bloque = preparar(evento);
            float capacidad = PDRectangle.A4.getHeight() - altoEncabezado - Estilos.LIMITE_INFERIOR;
            boolean extenso = bloque.alto() > capacidad;
            // Medir antes de dibujar permite trasladar un registro completo a la siguiente página.
            if (contenido == null || y - bloque.alto() < Estilos.LIMITE_INFERIOR) nuevaPagina();
            cabeceraRegistro(bloque, false);
            for (var campo : bloque.campos()) {
                boolean etiquetaPendiente = true;
                for (var parte : campo.lineas()) {
                    if (extenso && y - Estilos.LINEA_DETALLE < Estilos.LIMITE_INFERIOR) {
                        nuevaPagina();
                        cabeceraRegistro(bloque, true);
                        etiquetaPendiente = true;
                    }
                    if (etiquetaPendiente) texto(campo.etiqueta(), Estilos.MARGEN, y, Estilos.ETIQUETA);
                    texto(parte, Estilos.MARGEN + Estilos.COLUMNA_VALOR, y, Estilos.VALOR);
                    etiquetaPendiente = false;
                    y -= Estilos.LINEA_DETALLE;
                }
                y -= Estilos.ENTRE_CAMPOS;
            }
            y -= Estilos.ANTES_SEPARADOR;
            if (y >= Estilos.LIMITE_INFERIOR) linea(y, Estilos.SEPARADOR, Estilos.GROSOR_SEPARADOR);
            y -= Estilos.ENTRE_REGISTROS;
        }

        private Bloque preparar(Evento e) throws IOException {
            var campos = new ArrayList<Campo>();
            campo(campos, "Nombre", e.nombre());
            campo(campos, "Dosis", e.dosis());
            campo(campos, "Peso", e.valorPeso() == null ? null : e.valorPeso().toPlainString() + " kg");
            campo(campos, "Motivo", e.motivo());
            campo(campos, "Diagnóstico", e.diagnostico());
            campo(campos, "Observaciones", e.observaciones());
            var tipos = envolver(tipo(e.tipo()), Estilos.TIPO, Estilos.ANCHO_TIPO);
            float alto = tipos.size() * Estilos.LINEA_CABECERA_EVENTO + Estilos.LINEA_A_DETALLES
                    + Estilos.ANTES_SEPARADOR + Estilos.ENTRE_REGISTROS;
            for (var campo : campos) alto += campo.lineas().size() * Estilos.LINEA_DETALLE + Estilos.ENTRE_CAMPOS;
            return new Bloque(FECHA.format(e.fecha()), tipos, campos, alto);
        }

        private void campo(List<Campo> campos, String etiqueta, String valor) throws IOException {
            if (valor != null && !valor.isBlank())
                campos.add(new Campo(etiqueta, envolver(valor, Estilos.VALOR, Estilos.ANCHO - Estilos.COLUMNA_VALOR)));
        }

        private void cabeceraRegistro(Bloque bloque, boolean continuacion) throws IOException {
            texto(bloque.fecha(), Estilos.MARGEN, y, Estilos.FECHA_EVENTO);
            for (int i = 0; i < bloque.tipo().size(); i++) {
                var parte = bloque.tipo().get(i);
                texto(parte, Estilos.MARGEN + Estilos.ANCHO - ancho(fuente, parte, Estilos.TIPO),
                        y - i * Estilos.LINEA_CABECERA_EVENTO, Estilos.TIPO);
            }
            y -= bloque.tipo().size() * Estilos.LINEA_CABECERA_EVENTO;
            if (continuacion) {
                texto("Continuación del registro", Estilos.MARGEN, y, Estilos.META);
                y -= Estilos.LINEA_CONTINUACION;
            }
            linea(y, Estilos.SEPARADOR, Estilos.GROSOR_SEPARADOR);
            y -= Estilos.LINEA_A_DETALLES;
        }

        private void texto(String valor, float x, float y, Texto estilo) throws IOException {
            escribir(contenido, fuente, valor, x, y, estilo);
        }

        private void linea(float altura, Color color, float grosor) throws IOException {
            contenido.setStrokingColor(color);
            contenido.setLineWidth(grosor);
            contenido.moveTo(Estilos.MARGEN, altura);
            contenido.lineTo(Estilos.MARGEN + Estilos.ANCHO, altura);
            contenido.stroke();
        }

        private List<String> envolver(String texto, Texto estilo, float maximo) throws IOException {
            var lineas = new ArrayList<String>();
            for (var parrafo : representarCaracteres(texto).replace("\r\n", "\n").replace('\r', '\n')
                    .replace("\t", "    ").split("\n", -1)) {
                if (parrafo.isEmpty()) { lineas.add(""); continue; }
                int inicio = 0;
                while (inicio < parrafo.length()) {
                    int cursor = inicio;
                    int ultimoEspacio = -1;
                    float medidaLinea = 0;
                    while (cursor < parrafo.length()) {
                        int punto = parrafo.codePointAt(cursor);
                        Float medida = anchos.get(punto);
                        if (medida == null) {
                            medida = fuente.getStringWidth(new String(Character.toChars(punto))) / 1000;
                            anchos.put(punto, medida);
                        }
                        float incremento = medida * estilo.tamano() + (cursor == inicio ? 0 : estilo.espaciado());
                        if (medidaLinea + incremento > maximo && cursor > inicio) break;
                        medidaLinea += incremento;
                        cursor += Character.charCount(punto);
                        if (Character.isWhitespace(punto)) ultimoEspacio = cursor;
                    }
                    int fin = cursor < parrafo.length() && ultimoEspacio > inicio ? ultimoEspacio : cursor;
                    lineas.add(parrafo.substring(inicio, fin).stripTrailing());
                    inicio = fin;
                    while (inicio < parrafo.length() && Character.isWhitespace(parrafo.codePointAt(inicio)))
                        inicio += Character.charCount(parrafo.codePointAt(inicio));
                }
            }
            return lineas;
        }

        private String representarCaracteres(String texto) throws IOException {
            var resultado = new StringBuilder();
            var normalizado = Normalizer.normalize(texto, Normalizer.Form.NFC);
            for (int i = 0; i < normalizado.length();) {
                int punto = normalizado.codePointAt(i);
                i += Character.charCount(punto);
                if (punto == '\n' || punto == '\r' || punto == '\t') { resultado.appendCodePoint(punto); continue; }
                var caracter = new String(Character.toChars(punto));
                try { fuente.encode(caracter); resultado.append(caracter); }
                catch (IllegalArgumentException error) { resultado.append(String.format(Locale.ROOT, "[U+%04X]", punto)); }
            }
            return resultado.toString();
        }

        @Override public void close() throws IOException {
            if (contenido != null) contenido.close();
        }
    }
}
