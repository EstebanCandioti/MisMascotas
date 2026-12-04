package com.MisMascotas.backend.Security;

import java.io.IOException;
import java.time.Instant;

import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import com.MisMascotas.backend.Service.CustomUserDetailsService;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Component
public class JwtFilter extends OncePerRequestFilter {

    private final JwtService jwtService;
    private final CustomUserDetailsService customUserDetailsService;

    public JwtFilter(JwtService jwtService, CustomUserDetailsService customUserDetailsService) {
        this.jwtService = jwtService;
        this.customUserDetailsService = customUserDetailsService;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {

        if (esEndpointPublicoDeAuth(request)) {
            filterChain.doFilter(request, response);
            return;
        }

        String authorizationHeader = request.getHeader("Authorization");

        if (authorizationHeader == null || !authorizationHeader.startsWith("Bearer ")) {
            filterChain.doFilter(request, response);
            return;
        }

        String token = authorizationHeader.substring(7);

        if (jwtService.esTokenPreAuth(token)) {
            escribirError(response, HttpServletResponse.SC_UNAUTHORIZED, "NO_AUTENTICADO", "Token de verificacion no valido para este endpoint");
            return;
        }

        var credenciales = jwtService.validarTokenAcceso(token);
        if (credenciales == null) {
            SecurityContextHolder.clearContext();
            escribirError(response, HttpServletResponse.SC_UNAUTHORIZED, "NO_AUTENTICADO", "Token ausente o invalido");
            return;
        }

        UserDetails userDetails;
        try {
            userDetails = customUserDetailsService.cargarParaTokenAcceso(
                    credenciales.usuarioId(), credenciales.email(), credenciales.versionSesion());
        } catch (UsernameNotFoundException ex) {
            SecurityContextHolder.clearContext();
            escribirError(response, HttpServletResponse.SC_UNAUTHORIZED, "NO_AUTENTICADO", "Token ausente o invalido");
            return;
        }

        UsernamePasswordAuthenticationToken authentication = new UsernamePasswordAuthenticationToken(
                userDetails, null, userDetails.getAuthorities());
        authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
        SecurityContextHolder.getContext().setAuthentication(authentication);

        filterChain.doFilter(request, response);
    }

    private boolean esEndpointPublicoDeAuth(HttpServletRequest request) {
        String path = request.getServletPath();
        String method = request.getMethod();

        return (HttpMethod.GET.matches(method) && "/auth/estado-codigo".equals(path))
                || HttpMethod.POST.matches(method)
                && ("/auth/register".equals(path)
                        || "/auth/login".equals(path)
                        || "/auth/verificar-codigo".equals(path)
                        || "/auth/reenviar-codigo".equals(path)
                        || "/auth/refresh".equals(path)
                        || "/auth/logout".equals(path)
                        || "/webhooks/mercado-pago".equals(path));
    }

    private void escribirError(HttpServletResponse response, int status, String codigo, String mensaje) throws IOException {
        response.setStatus(status);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write(String.format(
                "{\"codigo\":\"%s\",\"mensaje\":\"%s\",\"timestamp\":\"%s\"}",
                codigo,
                mensaje,
                Instant.now()));
    }
}
