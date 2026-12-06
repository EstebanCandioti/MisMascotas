"use client";

import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  getCurrentUser,
  obtenerEstadoCodigo,
  login as loginRequest,
  logoutSession,
  refreshAuthSession,
  reenviarCodigo as reenviarCodigoRequest,
  register as registerRequest,
  verifyCode as verifyCodeRequest,
} from "@/features/auth/api";
import type {
  AuthSession,
  AuthStatus,
  EstadoCodigoResponse,
  LoginRequest,
  PreAuthResponse,
  RegisterRequest,
  UserProfile,
} from "@/features/auth/types";
import { actualizarEstadoDeCodigo } from "@/features/auth/code-state";
import type { StoredPreAuth } from "@/lib/auth/session-storage";
import { configureApiAuth } from "@/lib/api/api-client";
import { ApiError } from "@/lib/api/api-error";
import {
  clearPreAuth,
  clearSession,
  readPreAuth,
  readSession,
  savePreAuth,
  saveSession,
} from "@/lib/auth/session-storage";

type AuthContextValue = {
  status: AuthStatus;
  user: UserProfile | null;
  preAuthMessage: string;
  notice: string;
  tipoAviso: "error" | "exito";
  finalizarSesionPorDesactivacion: () => void;
  reenvioDisponibleEn: number | null;
  intentosRestantes: number | null;
  reenviarCodigo: () => Promise<void>;
  login: (request: LoginRequest) => Promise<void>;
  register: (request: RegisterRequest) => Promise<void>;
  verifyCode: (code: string) => Promise<void>;
  cancelVerification: () => void;
  logout: () => Promise<void>;
  reloadProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<UserProfile | null>(null);
  const [preAuth, setPreAuth] = useState<StoredPreAuth | null>(null);
  const [notice, setNotice] = useState("");
  const [tipoAviso, setTipoAviso] = useState<"error" | "exito">("error");
  const versionSesionLocal = useRef(0);
  const desactivacionConfirmada = useRef(false);
  const [reenvioDisponibleEn, setReenvioDisponibleEn] = useState<number | null>(null);

  const limpiarSesionLocal = useCallback(() => {
    // Invalida también respuestas de perfil que todavía estén en curso.
    versionSesionLocal.current += 1;
    clearSession();
    clearPreAuth();
    setUser(null);
    setPreAuth(null);
    setReenvioDisponibleEn(null);
    setNotice("");
    setTipoAviso("error");
    setStatus("anonymous");
  }, []);

  const finalizarSesionPorDesactivacion = useCallback(() => {
    limpiarSesionLocal();
    desactivacionConfirmada.current = true;
    setNotice("Tu cuenta fue desactivada.");
    setTipoAviso("exito");
  }, [limpiarSesionLocal]);

  const expireSession = useCallback(() => {
    // Una petición anterior puede recibir 401 después del 204 de desactivación.
    if (desactivacionConfirmada.current) return;
    limpiarSesionLocal();
    setNotice("Tu sesión venció. Iniciá sesión nuevamente.");
  }, [limpiarSesionLocal]);

  const applyRefreshedSession = useCallback(async (refreshToken: string) => {
    const session = await refreshAuthSession(refreshToken);

    // El logout puede ejecutarse mientras el backend está rotando el token.
    // Si la sesión original ya no es la vigente, no resucitarla con la respuesta tardía.
    if (readSession()?.refreshToken !== refreshToken) {
      try {
        await logoutSession(session.refreshToken);
      } catch {
        // La limpieza local ya ocurrió; la revocación remota es best effort.
      }
      throw new ApiError("La sesión fue cerrada.", { kind: "session-expired" });
    }

    saveSession(session);
    setStatus("authenticated");
    return session;
  }, []);

  const loadProfile = useCallback(async () => {
    const versionAlConsultar = versionSesionLocal.current;
    const profile = await getCurrentUser();
    if (versionAlConsultar === versionSesionLocal.current) setUser(profile);
  }, []);

  useEffect(() => configureApiAuth({
    getSession: readSession,
    refreshSession: applyRefreshedSession,
    onSessionExpired: expireSession,
  }), [applyRefreshedSession, expireSession]);

  const guardarEstadoDeCodigo = useCallback((pendiente: StoredPreAuth, estado: EstadoCodigoResponse) => {
    const actualizado = actualizarEstadoDeCodigo(pendiente, estado);
    savePreAuth(actualizado);
    setPreAuth(actualizado);
    setReenvioDisponibleEn(actualizado.reenvioDisponibleEn ?? null);
  }, []);

  const invalidarPreautenticacion = useCallback(() => {
    clearPreAuth();
    setPreAuth(null);
    setReenvioDisponibleEn(null);
    setNotice("Tu verificación venció o ya no es válida. Iniciá sesión nuevamente.");
    setStatus("anonymous");
  }, []);

  const sincronizarEstadoDeCodigo = useCallback(async (token: string) => {
    const estado = await obtenerEstadoCodigo(token);
    const pendiente = readPreAuth();
    // Una respuesta tardía no debe recuperar una verificación cancelada o reemplazada.
    if (pendiente?.token !== token || readSession()) return;
    guardarEstadoDeCodigo(pendiente, estado);
    setNotice("");
  }, [guardarEstadoDeCodigo]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const session = readSession();
      if (session) {
        setStatus("authenticated");
        void loadProfile().catch(() => {
          // The API layer handles an expired session. Network errors leave the
          // valid local session available so the user can retry later.
        });
        return;
      }

      const pending = readPreAuth();
      if (pending) {
        setPreAuth(pending);
        setReenvioDisponibleEn(pending.reenvioDisponibleEn ?? null);
        // Al recargar, el servidor confirma los intentos y la espera real antes de habilitar el formulario.
        void obtenerEstadoCodigo(pending.token).then((estado) => {
          if (!active || readPreAuth()?.token !== pending.token || readSession()) return;
          guardarEstadoDeCodigo(pending, estado);
          setStatus("awaiting-code");
        }).catch((error: unknown) => {
          if (!active || readPreAuth()?.token !== pending.token || readSession()) return;
          if (error instanceof ApiError && error.status === 401) {
            invalidarPreautenticacion();
            return;
          }
          // Sin confirmación no mostramos intentos antiguos como si fueran actuales.
          const pendienteSinIntentos = { ...pending };
          delete pendienteSinIntentos.intentosRestantes;
          savePreAuth(pendienteSinIntentos);
          setPreAuth(pendienteSinIntentos);
          setNotice("No pudimos actualizar el estado del código. Intentá verificarlo o pedir otro cuando esté permitido.");
          setStatus("awaiting-code");
        });
        return;
      }

      setStatus("anonymous");
    });

    return () => {
      active = false;
    };
  }, [guardarEstadoDeCodigo, invalidarPreautenticacion, loadProfile]);

  const beginVerification = useCallback((response: PreAuthResponse) => {
    desactivacionConfirmada.current = false;
    setTipoAviso("error");
    clearSession();
    guardarEstadoDeCodigo(response, response);
    setNotice("");
    setStatus("awaiting-code");
  }, [guardarEstadoDeCodigo]);

  const registrarEsperaDeCodigo = useCallback((error: unknown) => {
    if (!(error instanceof ApiError)
      || error.status !== 429
      || error.code !== "ESPERA_CODIGO_VERIFICACION"
      || error.retryAfterSeconds === undefined) return;

    // Una fecha absoluta evita que el contador se atrase cuando la pestaña queda inactiva.
    const disponibleEn = Date.now() + error.retryAfterSeconds * 1000;
    setReenvioDisponibleEn(disponibleEn);
    const pendiente = readPreAuth();
    if (pendiente) {
      const actualizado = { ...pendiente, reenvioDisponibleEn: disponibleEn };
      savePreAuth(actualizado);
      setPreAuth(actualizado);
    }
  }, []);

  const manejarErrorDePreautenticacion = useCallback((error: unknown, registrarEspera = true): never => {
    if (registrarEspera) registrarEsperaDeCodigo(error);
    if (error instanceof ApiError && error.status === 401) {
      invalidarPreautenticacion();
      throw new ApiError("Tu verificación venció o ya no es válida. Iniciá sesión nuevamente.", {
        kind: "backend",
        status: 401,
        ...(error.code === undefined ? {} : { code: error.code }),
        cause: error,
      });
    }
    throw error;
  }, [invalidarPreautenticacion, registrarEsperaDeCodigo]);

  const login = useCallback(async (request: LoginRequest) => {
    try {
      beginVerification(await loginRequest(request));
    } catch (error) {
      registrarEsperaDeCodigo(error);
      throw error;
    }
  }, [beginVerification, registrarEsperaDeCodigo]);

  const register = useCallback(async (request: RegisterRequest) => {
    try {
      beginVerification(await registerRequest(request));
    } catch (error) {
      registrarEsperaDeCodigo(error);
      throw error;
    }
  }, [beginVerification, registrarEsperaDeCodigo]);

  const reenviarCodigo = useCallback(async () => {
    if (!preAuth) throw new Error("No hay una verificación pendiente.");
    if (reenvioDisponibleEn !== null && Date.now() < reenvioDisponibleEn) return;
    try {
      const respuesta = await reenviarCodigoRequest(preAuth.token);
      // El 200 reemplaza la preautenticación completa; no crea una sesión autenticada.
      beginVerification(respuesta);
    } catch (error) {
      manejarErrorDePreautenticacion(error);
    }
  }, [beginVerification, manejarErrorDePreautenticacion, preAuth, reenvioDisponibleEn]);

  const verifyCode = useCallback(async (code: string) => {
    if (!preAuth) throw new Error("No hay una verificación pendiente.");
    let session: AuthSession;
    try {
      // La espera para reenviar nunca impide verificar el código vigente.
      session = await verifyCodeRequest({ codigo: code }, preAuth.token);
    } catch (error) {
      let estadoSincronizado = false;
      if (error instanceof ApiError && (
        error.code === "CODIGO_INVALIDO"
        || error.code === "CODIGO_EXPIRADO"
        || error.code === "ESPERA_CODIGO_VERIFICACION"
      )) {
        // El backend conoce cuántos intentos se consumieron; no los descontamos localmente.
        const pendiente = readPreAuth();
        if (pendiente?.token === preAuth.token) {
          const pendienteSinIntentos = { ...pendiente };
          delete pendienteSinIntentos.intentosRestantes;
          savePreAuth(pendienteSinIntentos);
          setPreAuth(pendienteSinIntentos);
        }
        try {
          await sincronizarEstadoDeCodigo(preAuth.token);
          estadoSincronizado = true;
        } catch (errorDeEstado) {
          if (errorDeEstado instanceof ApiError && errorDeEstado.status === 401) {
            return manejarErrorDePreautenticacion(errorDeEstado);
          }
          // Conservamos el error original y dejamos de mostrar un contador de intentos desactualizado.
          setNotice("No pudimos actualizar los intentos restantes. Volvé a intentar cuando se restablezca la conexión.");
        }
      }
      // El estado consultado es posterior al error y tiene prioridad sobre su Retry-After.
      return manejarErrorDePreautenticacion(error, !estadoSincronizado);
    }
    saveSession(session);
    clearPreAuth();
    setPreAuth(null);
    setNotice("");
    setStatus("authenticated");
    setReenvioDisponibleEn(null);
    await loadProfile();
  }, [loadProfile, manejarErrorDePreautenticacion, preAuth, sincronizarEstadoDeCodigo]);

  const cancelVerification = useCallback(() => {
    setReenvioDisponibleEn(null);
    clearPreAuth();
    setPreAuth(null);
    setNotice("");
    setStatus("anonymous");
  }, []);

  const logout = useCallback(async () => {
    const session = readSession();
    desactivacionConfirmada.current = false;
    limpiarSesionLocal();

    if (session?.refreshToken) {
      try {
        await logoutSession(session.refreshToken);
      } catch {
        // Local logout is authoritative. A remote failure must never leave the
        // user trapped in an authenticated UI.
      }
    }
  }, [limpiarSesionLocal]);

  const value = useMemo<AuthContextValue>(() => ({
    status,
    user,
    preAuthMessage: preAuth?.mensaje ?? "",
    reenvioDisponibleEn,
    intentosRestantes: preAuth?.intentosRestantes ?? null,
    reenviarCodigo,
    notice,
    tipoAviso,
    finalizarSesionPorDesactivacion,
    login,
    register,
    verifyCode,
    cancelVerification,
    logout,
    reloadProfile: loadProfile,
  }), [
    cancelVerification,
    loadProfile,
    login,
    logout,
    notice,
    tipoAviso,
    finalizarSesionPorDesactivacion,
    preAuth?.mensaje,
    preAuth?.intentosRestantes,
    reenvioDisponibleEn,
    reenviarCodigo,
    register,
    status,
    user,
    verifyCode,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth debe utilizarse dentro de AuthProvider");
  return context;
}
