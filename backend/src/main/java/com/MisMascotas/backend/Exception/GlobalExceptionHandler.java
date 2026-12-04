package com.MisMascotas.backend.Exception;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;

import tools.jackson.core.JacksonException;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.validation.FieldError;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(EsperaCodigoVerificacionException.class)
    public ResponseEntity<ErrorResponse> esperaCodigoVerificacion(EsperaCodigoVerificacionException ex) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header(org.springframework.http.HttpHeaders.RETRY_AFTER, Long.toString(ex.getSegundosRestantes()))
                .body(new ErrorResponse("ESPERA_CODIGO_VERIFICACION", ex.getMessage(), Instant.now()));
    }

    @ExceptionHandler(HistorialSinRegistrosException.class)
    public ResponseEntity<ErrorResponse> historialSinRegistros(HistorialSinRegistrosException ex) {
        return buildResponse(HttpStatus.CONFLICT, "HISTORIAL_SIN_REGISTROS", ex.getMessage());
    }

    @ExceptionHandler(CuidadoCompartidoException.class)
    public ResponseEntity<ErrorResponse> handleCuidadoCompartido(CuidadoCompartidoException ex) {
        return buildResponse(ex.isExpirada() ? HttpStatus.GONE : HttpStatus.CONFLICT, ex.getCodigo(), ex.getMessage());
    }

    @ExceptionHandler(PremiumRequeridoException.class)
    public ResponseEntity<ErrorResponse> handlePremiumRequerido(PremiumRequeridoException ex) {
        return buildResponse(HttpStatus.FORBIDDEN, "PREMIUM_REQUERIDO", ex.getMessage());
    }

    private static final Logger logger = LoggerFactory.getLogger(GlobalExceptionHandler.class);
    private static final int MAX_EXCEPCIONES_DIAGNOSTICO = 16;
    private static final int MAX_MARCOS_DIAGNOSTICO = 40;

    @ExceptionHandler(DesactivacionNoConfirmadaException.class)
    public ResponseEntity<ErrorResponse> handleDesactivacionNoConfirmada(DesactivacionNoConfirmadaException ex) {
        return buildResponse(HttpStatus.CONFLICT, "DESACTIVACION_NO_CONFIRMADA", ex.getMessage());
    }

    @ExceptionHandler(RecursoNoEncontradoException.class)
    public ResponseEntity<ErrorResponse> handleRecursoNoEncontradoException(RecursoNoEncontradoException ex) {
        return buildResponse(HttpStatus.NOT_FOUND, "RECURSO_NO_ENCONTRADO", ex.getMessage());
    }

    @ExceptionHandler(CodigoExpiradoException.class)
    public ResponseEntity<ErrorResponse> handleCodigoExpiradoException(CodigoExpiradoException ex) {
        return buildResponse(HttpStatus.GONE, "CODIGO_EXPIRADO", ex.getMessage());
    }

    @ExceptionHandler(CodigoInvalidoException.class)
    public ResponseEntity<ErrorCodigoVerificacionResponse> handleCodigoInvalidoException(CodigoInvalidoException ex) {
        return ResponseEntity.badRequest().body(new ErrorCodigoVerificacionResponse(
                "CODIGO_INVALIDO", ex.getMessage(), Instant.now(), ex.getIntentosRestantes()));
    }

    @ExceptionHandler(AccesoDenegadoException.class)
    public ResponseEntity<ErrorResponse> handleAccesoDenegadoException(AccesoDenegadoException ex) {
        return buildResponse(HttpStatus.FORBIDDEN, "ACCESO_DENEGADO", ex.getMessage());
    }

    @ExceptionHandler(RefreshTokenInvalidoException.class)
    public ResponseEntity<ErrorResponse> handleRefreshTokenInvalidoException(RefreshTokenInvalidoException ex) {
        return buildResponse(HttpStatus.UNAUTHORIZED, "NO_AUTENTICADO", ex.getMessage());
    }

    @ExceptionHandler(LimiteMascotasAlcanzadoException.class)
    public ResponseEntity<ErrorResponse> handleLimiteMascotasAlcanzadoException(LimiteMascotasAlcanzadoException ex) {
        return buildResponse(HttpStatus.CONFLICT, "LIMITE_MASCOTAS_ALCANZADO", ex.getMessage());
    }

    @ExceptionHandler(LimiteBadgesAlcanzadoException.class)
    public ResponseEntity<ErrorResponse> handleLimiteBadgesAlcanzadoException(LimiteBadgesAlcanzadoException ex) {
        return buildResponse(HttpStatus.CONFLICT, "LIMITE_BADGES_ALCANZADO", ex.getMessage());
    }

    @ExceptionHandler(EstadoNoConfiguradoException.class)
    public ResponseEntity<ErrorResponse> handleEstadoNoConfiguradoException(EstadoNoConfiguradoException ex) {
        logger.error("Error de configuracion de estados", ex);
        return buildResponse(HttpStatus.INTERNAL_SERVER_ERROR, "ESTADO_NO_CONFIGURADO", ex.getMessage());
    }

    @ExceptionHandler(ReglaNegocioException.class)
    public ResponseEntity<ErrorResponse> handleReglaNegocioException(ReglaNegocioException ex) {
        return buildResponse(HttpStatus.BAD_REQUEST, "ERROR_NEGOCIO", ex.getMessage());
    }

    @ExceptionHandler(ValidacionRequestException.class)
    public ResponseEntity<ErrorResponse> handleValidacionRequestException(ValidacionRequestException ex) {
        return buildResponse(HttpStatus.BAD_REQUEST, "ERROR_VALIDACION", ex.getMessage());
    }
    @ExceptionHandler(EmailYaRegistradoException.class)
    public ResponseEntity<ErrorResponse> emailYaRegistrado(EmailYaRegistradoException ex) {
        return buildResponse(HttpStatus.CONFLICT, "ERROR_NEGOCIO", ex.getMessage());
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ErrorResponse> handleIllegalArgumentException(IllegalArgumentException ex) {
        return buildResponse(HttpStatus.BAD_REQUEST, "ERROR_NEGOCIO", ex.getMessage());
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> handleValidationException(MethodArgumentNotValidException ex) {
        Map<String, String> erroresPorCampo = new LinkedHashMap<>();
        for (FieldError error : ex.getBindingResult().getFieldErrors()) {
            erroresPorCampo.putIfAbsent(error.getField(), formatearErrorCampo(error));
        }

        String mensaje = erroresPorCampo.values()
                .stream()
                .collect(Collectors.joining("; "));

        return buildResponse(HttpStatus.BAD_REQUEST, "ERROR_VALIDACION", mensaje);
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ErrorResponse> parametroConTipoInvalido(MethodArgumentTypeMismatchException ex) {
        String motivo = java.util.UUID.class.equals(ex.getRequiredType())
                ? "El identificador debe ser un UUID valido"
                : "El valor no tiene un formato valido";
        return buildResponse(HttpStatus.BAD_REQUEST, "ERROR_VALIDACION", ex.getName() + ": " + motivo);
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<ErrorResponse> parametroObligatorioAusente(MissingServletRequestParameterException ex) {
        return buildResponse(HttpStatus.BAD_REQUEST, "ERROR_VALIDACION",
                ex.getParameterName() + ": El parametro es obligatorio");
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ErrorResponse> tipoContenidoNoAdmitido(HttpMediaTypeNotSupportedException ex) {
        return ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE)
                .headers(cabeceras -> {
                    if (!ex.getSupportedMediaTypes().isEmpty()) cabeceras.setAccept(ex.getSupportedMediaTypes());
                })
                .body(new ErrorResponse("TIPO_CONTENIDO_NO_SOPORTADO",
                        "El Content-Type de la solicitud no esta admitido", Instant.now()));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ErrorResponse> handleHttpMessageNotReadableException(HttpMessageNotReadableException ex) {
        if (contieneErrorEnCampo(ex, "intervaloValor")) {
            return buildResponse(HttpStatus.BAD_REQUEST, "ERROR_VALIDACION",
                    "intervaloValor: debe ser un entero válido");
        }

        for (String campo : java.util.List.of("fechaHoraInicio", "fechaFin")) {
            if (contieneErrorEnCampo(ex, campo)) {
                return buildResponse(HttpStatus.BAD_REQUEST, "ERROR_VALIDACION",
                        campo + ": debe ser un instante ISO 8601 válido");
            }
        }

        if (contieneErrorEnCampo(ex, "fecha")) {
            return buildResponse(
                    HttpStatus.BAD_REQUEST,
                    "ERROR_VALIDACION",
                    "fecha: La fecha no tiene un formato valido o no existe");
        }

        if (contieneErrorEnCampo(ex, "fechaNacimiento")) {
            return buildResponse(
                    HttpStatus.BAD_REQUEST,
                    "ERROR_VALIDACION",
                    "fechaNacimiento: La fecha de nacimiento no tiene un formato valido o no existe");
        }

        if (contieneErrorEnCampo(ex, "valorPeso")) {
            return buildResponse(
                    HttpStatus.BAD_REQUEST,
                    "ERROR_VALIDACION",
                    "valorPeso: El valor de peso debe ser numerico");
        }

        return buildResponse(HttpStatus.BAD_REQUEST, "ERROR_VALIDACION",
                "El cuerpo debe contener un JSON valido y compatible con los campos esperados");
    }

    @ExceptionHandler(AuthenticationException.class)
    public ResponseEntity<ErrorResponse> handleAuthenticationException(AuthenticationException ex) {
        return buildResponse(HttpStatus.UNAUTHORIZED, "NO_AUTENTICADO", "Credenciales invalidas");
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ErrorResponse> handleAccessDeniedException(AccessDeniedException ex) {
        return buildResponse(HttpStatus.FORBIDDEN, "ACCESO_DENEGADO", "No tenes permisos para realizar esta accion");
    }

    @ExceptionHandler(org.springframework.web.HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ErrorResponse> metodoNoPermitido(org.springframework.web.HttpRequestMethodNotSupportedException ex) {
        var permitidos = ex.getSupportedHttpMethods();
        return ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED)
                .allow(permitidos == null ? new org.springframework.http.HttpMethod[0]
                        : permitidos.toArray(org.springframework.http.HttpMethod[]::new))
                .body(new ErrorResponse("METODO_NO_PERMITIDO", "El metodo HTTP no esta permitido para este recurso", Instant.now()));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorResponse> handleGenericException(Exception ex) {
        // Los mensajes y el Throwable original pueden incluir SQL, credenciales o datos de la petición.
        logger.error("Error inesperado. Diagnostico tecnico sin mensajes de excepcion:\n{}", diagnosticoSeguro(ex));
        return buildResponse(HttpStatus.INTERNAL_SERVER_ERROR, "ERROR_INTERNO", "Ocurrio un error inesperado");
    }

    private String diagnosticoSeguro(Throwable error) {
        var detalle = new StringBuilder();
        var revisadas = java.util.Collections.newSetFromMap(new java.util.IdentityHashMap<Throwable, Boolean>());
        describirExcepcion(error, "Excepcion", detalle, revisadas);
        return detalle.toString();
    }

    private void describirExcepcion(Throwable error, String relacion, StringBuilder detalle,
            java.util.Set<Throwable> revisadas) {
        if (error == null) return;
        if (revisadas.size() >= MAX_EXCEPCIONES_DIAGNOSTICO) {
            detalle.append("Causas adicionales omitidas\n");
            return;
        }
        if (!revisadas.add(error)) {
            detalle.append("Referencia de excepcion repetida omitida\n");
            return;
        }
        detalle.append(relacion).append(": ").append(error.getClass().getName());
        if (error instanceof java.sql.SQLException sql) {
            String estado = sql.getSQLState();
            if (estado != null && estado.matches("[0-9A-Z]{5}")) detalle.append(" SQLState=").append(estado);
        }
        detalle.append('\n');
        var marcos = error.getStackTrace();
        for (int i = 0; i < Math.min(marcos.length, MAX_MARCOS_DIAGNOSTICO); i++) {
            detalle.append("\tat ").append(marcos[i]).append('\n');
        }
        if (marcos.length > MAX_MARCOS_DIAGNOSTICO) detalle.append("\tMarcos adicionales omitidos\n");
        describirExcepcion(error.getCause(), "Causada por", detalle, revisadas);
        var suprimidas = error.getSuppressed();
        for (int i = 0; i < Math.min(suprimidas.length, MAX_EXCEPCIONES_DIAGNOSTICO); i++) {
            if (revisadas.size() >= MAX_EXCEPCIONES_DIAGNOSTICO) {
                detalle.append("Excepciones suprimidas adicionales omitidas\n");
                break;
            }
            describirExcepcion(suprimidas[i], "Excepcion suprimida", detalle, revisadas);
        }
    }

    private String formatearErrorCampo(FieldError error) {
        return error.getField() + ": " + error.getDefaultMessage();
    }

    private boolean contieneErrorEnCampo(Throwable error, String campo) {
        Throwable causa = error;
        while (causa != null) {
            if (causa instanceof JacksonException jacksonException
                    && jacksonException.getPath().stream()
                            .anyMatch(referencia -> campo.equals(referencia.getPropertyName()))) {
                return true;
            }
            causa = causa.getCause();
        }
        return false;
    }

    private ResponseEntity<ErrorResponse> buildResponse(HttpStatus status, String codigo, String mensaje) {
        ErrorResponse error = new ErrorResponse(codigo, mensaje, Instant.now());
        return ResponseEntity.status(status).body(error);
    }
}
