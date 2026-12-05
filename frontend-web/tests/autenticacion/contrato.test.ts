import { comprobarContrato } from "../compartido/contratos";

comprobarContrato("AuthResponseDTO", "features/auth/types.ts", "AuthSession", {"nulos": []});
comprobarContrato("LoginResponseDTO", "features/auth/types.ts", "PreAuthResponse", {"nulos": []});
comprobarContrato("EstadoCodigoVerificacionResponseDTO", "features/auth/types.ts", "EstadoCodigoResponse", {"nulos": []});
comprobarContrato("UsuarioResponseDTO", "features/auth/types.ts", "UserProfile", {"nulos": []});
comprobarContrato("LoginRequestDTO", "features/auth/types.ts", "LoginRequest", {"solicitud": true});
comprobarContrato("RegistroRequestDTO", "features/auth/types.ts", "RegisterRequest", {"solicitud": true});
comprobarContrato("VerificarCodigoRequestDTO", "features/auth/types.ts", "VerifyCodeRequest", {"solicitud": true});
comprobarContrato("RefreshTokenRequestDTO", "features/auth/types.ts", "RefreshTokenRequest", {"solicitud": true});
