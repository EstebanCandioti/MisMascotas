import { apiRequest } from "@/lib/api/api-client";
import type {
  AuthSession,
  EstadoCodigoResponse,
  LoginRequest,
  PreAuthResponse,
  RefreshTokenRequest,
  RegisterRequest,
  UserProfile,
  VerifyCodeRequest,
} from "@/features/auth/types";

export function register(request: RegisterRequest): Promise<PreAuthResponse> {
  return apiRequest("/auth/register", { method: "POST", body: request });
}

export function login(request: LoginRequest): Promise<PreAuthResponse> {
  return apiRequest("/auth/login", { method: "POST", body: request });
}

export function verifyCode(
  request: VerifyCodeRequest,
  preAuthToken: string,
): Promise<AuthSession> {
  return apiRequest("/auth/verificar-codigo", {
    method: "POST",
    body: request,
    bearerToken: preAuthToken,
  });
}

// El token es de preautenticación: un rechazo no debe intentar renovar una sesión.
export function reenviarCodigo(preAuthToken: string): Promise<PreAuthResponse> {
  return apiRequest("/auth/reenviar-codigo", {
    method: "POST",
    bearerToken: preAuthToken,
  });
}

export function obtenerEstadoCodigo(preAuthToken: string): Promise<EstadoCodigoResponse> {
  return apiRequest("/auth/estado-codigo", {
    method: "GET",
    bearerToken: preAuthToken,
  });
}

export function refreshAuthSession(refreshToken: string): Promise<AuthSession> {
  const request: RefreshTokenRequest = { refreshToken };
  return apiRequest("/auth/refresh", { method: "POST", body: request });
}

export function logoutSession(refreshToken: string): Promise<void> {
  const request: RefreshTokenRequest = { refreshToken };
  return apiRequest("/auth/logout", { method: "POST", body: request });
}

export function getCurrentUser(): Promise<UserProfile> {
  return apiRequest("/usuario/me", { authenticated: true });
}
