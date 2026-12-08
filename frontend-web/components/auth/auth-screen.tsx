"use client";

import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, KeyRound, Mail, PawPrint, ShieldCheck } from "lucide-react";

import { useAuth } from "@/features/auth/auth-context";
import { ApiError, getApiErrorMessage } from "@/lib/api/api-error";

export function AuthScreen() {
  const {
    status,
    notice,
    tipoAviso,
    preAuthMessage,
    reenvioDisponibleEn,
    intentosRestantes,
    reenviarCodigo,
    login,
    register,
    verifyCode,
    cancelVerification,
  } = useAuth();
  const [registerMode, setRegisterMode] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [reenviando, setReenviando] = useState(false);
  const [ahora, setAhora] = useState(() => Date.now());
  const peticionEnCurso = useRef(false);
  const idAvisoDeEspera = useId();

  useEffect(() => {
    if (reenvioDisponibleEn === null) return;
    let activo = true;
    const actualizarReloj = () => {
      if (!activo) return;
      const instanteActual = Date.now();
      setAhora(instanteActual);
      if (instanteActual >= reenvioDisponibleEn) window.clearInterval(intervalo);
    };
    const intervalo = window.setInterval(actualizarReloj, 1000);
    // Incluye los plazos recuperados por el provider, que no pasan por un envío del formulario.
    queueMicrotask(actualizarReloj);
    return () => {
      activo = false;
      window.clearInterval(intervalo);
    };
  }, [reenvioDisponibleEn]);

  const segundosRestantes = reenvioDisponibleEn === null
    ? 0
    : Math.max(0, Math.ceil((reenvioDisponibleEn - ahora) / 1000));
  const esperaActiva = segundosRestantes > 0;
  const tiempoRestante = `${Math.floor(segundosRestantes / 60)}:${String(segundosRestantes % 60).padStart(2, "0")}`;
  const avisoDeEspera = esperaActiva
    ? <p id={idAvisoDeEspera} className="auth-wait" role="status">Podés pedir otro código en {tiempoRestante}.</p>
    : null;

  const aviso = error
    ? <p className="auth-error" role="alert">{error}</p>
    : notice && <p className={tipoAviso === "exito" ? "auth-success" : "auth-error"} role={tipoAviso === "exito" ? "status" : "alert"}>{notice}</p>;

  const run = async (action: () => Promise<void>, esReenvio = false) => {
    // Evita envíos duplicados incluso antes de que React actualice el botón.
    if (peticionEnCurso.current) return;
    peticionEnCurso.current = true;
    setReenviando(esReenvio);
    setError("");
    setSubmitting(true);
    try {
      await action();
    } catch (caught) {
      const muestraCuentaRegresiva = caught instanceof ApiError
        && caught.status === 429
        && caught.code === "ESPERA_CODIGO_VERIFICACION"
        && caught.retryAfterSeconds !== undefined
        && caught.retryAfterSeconds > 0;
      setError(muestraCuentaRegresiva ? "" : getApiErrorMessage(caught));
    } finally {
      // Actualiza de inmediato el reloj al recibir una nueva espera del servidor.
      setAhora(Date.now());
      peticionEnCurso.current = false;
      setReenviando(false);
      setSubmitting(false);
    }
  };

  const submitCredentials = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Un envío directo también debe respetar los controles del formulario.
    if (!event.currentTarget.checkValidity()) {
      setError("Completá los campos obligatorios con datos válidos.");
      return;
    }
    const values = new FormData(event.currentTarget);
    const email = String(values.get("email") ?? "").trim();
    const password = String(values.get("password") ?? "");

    if (registerMode) {
      const passwordConfirmation = String(values.get("passwordConfirmation") ?? "");
      if (password !== passwordConfirmation) {
        setError("Las contraseñas no coinciden.");
        return;
      }
      const nombre = [values.get("firstName"), values.get("lastName")]
        .map((value) => String(value ?? "").trim())
        .filter(Boolean)
        .join(" ");
      void run(() => register({ nombre, email, password }));
      return;
    }

    if (esperaActiva) return;
    void run(() => login({ email, password }));
  };

  const submitCode = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (intentosRestantes === 0) return;
    const values = new FormData(event.currentTarget);
    const codigo = String(values.get("code") ?? "").trim();
    // El código es texto: conserva ceros iniciales y evita consumir intentos con formato inválido.
    if (!/^[0-9]{6}$/.test(codigo)) {
      setError("Ingresá un código de 6 dígitos.");
      return;
    }
    void run(() => verifyCode(codigo));
  };

  const authBrand = (
    <section className="auth-brand">
      <div className="logo-big"><PawPrint /></div>
      <span>Tu familia, siempre cuidada</span>
      <h1>Mis Mascotas</h1>
      <p>Organizá la salud, los cuidados y los recuerdos de quienes hacen tu hogar más feliz.</p>
      <div className="auth-pets"><span>🐶</span><span>🐱</span><span>🐰</span><span>🐦</span></div>
    </section>
  );

  if (status === "loading") {
    return (
      <main className="auth-page">
        {authBrand}
        <section className="auth-card auth-loading" aria-live="polite">
          <div className="mobile-logo"><PawPrint /><b>Mis Mascotas</b></div>
          <span className="eyebrow">MIS MASCOTAS</span>
          <h2>Recuperando sesión…</h2>
          <p>Estamos verificando tu acceso.</p>
        </section>
      </main>
    );
  }

  if (status === "awaiting-code") {
    return (
      <main className="auth-page">
        {authBrand}
        <section className="auth-card">
          <div className="mobile-logo"><PawPrint /><b>Mis Mascotas</b></div>
          <span className="eyebrow">VERIFICACIÓN EN DOS PASOS</span>
          <h2>Revisá tu correo</h2>
          <p>{preAuthMessage || "Ingresá el código de verificación que te enviamos."}</p>
          <form onSubmit={submitCode}>
            <label>Código de verificación
              <div className="input-icon auth-code-input">
                <KeyRound />
                <input name="code" required autoFocus autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]*" minLength={6} maxLength={6} placeholder="000000" />
              </div>
            </label>
            {intentosRestantes !== null && intentosRestantes !== undefined && (
              <p className={`auth-attempts${intentosRestantes === 0 ? " auth-attempts--exhausted" : intentosRestantes <= 2 ? " auth-attempts--warning" : ""}`} role="status">
                <ShieldCheck aria-hidden="true" />
                <span>{intentosRestantes === 0
                  ? "Este código agotó sus intentos. Pedí otro cuando termine la espera."
                  : <>Podés intentar este código <strong>{intentosRestantes}</strong> {intentosRestantes === 1 ? "vez" : "veces"} más antes de que se anule.</>}</span>
              </p>
            )}
            {aviso}
            <button className="primary" type="submit" disabled={submitting || intentosRestantes === 0}>
              {submitting && !reenviando ? "Verificando…" : "Verificar código"}<ChevronRight />
            </button>
            {avisoDeEspera}
            <button className="auth-back auth-resend" type="button" onClick={() => void run(reenviarCodigo, true)} disabled={submitting || esperaActiva} aria-describedby={esperaActiva ? idAvisoDeEspera : undefined}>
              {reenviando ? "Enviando código…" : "Pedir otro código"}
            </button>
            <button className="auth-back" type="button" onClick={() => { setError(""); cancelVerification(); }} disabled={submitting}>
              <ChevronLeft /> Volver al inicio de sesión
            </button>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main className="auth-page">
      {authBrand}
      <section className="auth-card">
        <div className="mobile-logo"><PawPrint /><b>Mis Mascotas</b></div>
        <span className="eyebrow">{registerMode ? "CREÁ TU CUENTA" : "BIENVENIDO DE NUEVO"}</span>
        <h2>{registerMode ? "Empecemos" : "Iniciar sesión"}</h2>
        <p>{registerMode ? "Completá tus datos para cuidar mejor." : "Ingresá para ver cómo están tus mascotas."}</p>
        <form onSubmit={submitCredentials}>
          {registerMode && (
            <div className="form-row">
              <label>Nombre<input name="firstName" required autoComplete="given-name" placeholder="Nombre" /></label>
              <label>Apellido<input name="lastName" autoComplete="family-name" placeholder="Apellido" /></label>
            </div>
          )}
          <label>Correo electrónico
            <div className="input-icon"><Mail /><input name="email" required type="email" autoComplete="email" placeholder="tu@correo.com" /></div>
          </label>
          <label>Contraseña
            <div className="input-icon"><ShieldCheck /><input name="password" required minLength={registerMode ? 8 : undefined} type={showPass ? "text" : "password"} autoComplete={registerMode ? "new-password" : "current-password"} /><button type="button" onClick={() => setShowPass(!showPass)}>{showPass ? "Ocultar" : "Ver"}</button></div>
          </label>
          {registerMode && <label>Repetir contraseña<input name="passwordConfirmation" required minLength={8} type={showPass ? "text" : "password"} autoComplete="new-password" placeholder="••••••••" /></label>}
          {aviso}
          {avisoDeEspera}
          <button className="primary" type="submit" disabled={submitting || (!registerMode && esperaActiva)}>{submitting ? "Conectando…" : registerMode ? "Crear cuenta" : "Ingresar"}<ChevronRight /></button>
        </form>
        <div className="auth-switch">{registerMode ? "¿Ya tenés cuenta?" : "¿No tenés cuenta?"} <button onClick={() => { setError(""); setRegisterMode(!registerMode); }}>{registerMode ? "Iniciar sesión" : "Registrate gratis"}</button></div>
        <small className="terms">Al continuar, aceptás los Términos y la Política de Privacidad.</small>
      </section>
    </main>
  );
}
