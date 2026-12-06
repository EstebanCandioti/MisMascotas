"use client";

import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { ShieldAlert } from "lucide-react";

import { useDesactivarCuenta } from "@/features/account/use-desactivar-cuenta";

const PALABRA_CONFIRMACION = "desactivar";

type DesactivarCuentaDialogProps = {
  onClose: () => void;
};

export function DesactivarCuentaDialog({ onClose }: DesactivarCuentaDialogProps) {
  const [confirmacion, setConfirmacion] = useState("");
  const { enviando, error, confirmarDesactivacion } = useDesactivarCuenta();
  const dialogoRef = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  const idDescripcion = useId();
  const puedeConfirmar = confirmacion === PALABRA_CONFIRMACION && !enviando;

  useEffect(() => {
    const dialogo = dialogoRef.current;
    if (!dialogo) return;
    // showModal lleva el diálogo a la capa superior y vuelve inerte el resto de la página.
    dialogo.showModal();
    const desbordeAnterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialogo.close();
      document.body.style.overflow = desbordeAnterior;
    };
  }, []);

  const enviar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (!puedeConfirmar) return;
    void confirmarDesactivacion();
  };

  return (
    <dialog
      ref={dialogoRef}
      className="modal account-deactivation-dialog"
      aria-labelledby={idTitulo}
      aria-describedby={idDescripcion}
      aria-busy={enviando}
      onCancel={(evento) => {
        // Escape puede cancelar la confirmación, pero nunca interrumpir una operación enviada.
        evento.preventDefault();
        if (!enviando) onClose();
      }}
    >
      <header>
        <div className="account-deactivation-heading">
          <ShieldAlert aria-hidden="true" />
          <h2 id={idTitulo}>¿Desactivar tu cuenta?</h2>
        </div>
      </header>
      <div id={idDescripcion} className="account-deactivation-description">
        <p>Se cerrarán todas tus sesiones y se cancelarán las renovaciones automáticas de tus suscripciones.</p>
        <p>Tus datos, mascotas, historial y pagos se conservarán. Los períodos ya abonados no se eliminan y esta acción no genera reembolsos.</p>
        <p>No podrás volver a ingresar mientras tu cuenta esté desactivada.</p>
      </div>
      <form className="modal-form" onSubmit={enviar}>
        <label>
          <span>Para confirmar, escribí <strong>{PALABRA_CONFIRMACION}</strong>.</span>
          <input
            name="confirmacion"
            value={confirmacion}
            onChange={(evento) => setConfirmacion(evento.target.value)}
            disabled={enviando}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        {enviando && <p className="account-deactivation-progress" role="status">Desactivando cuenta… Esperá mientras confirmamos la operación.</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" disabled={enviando} onClick={onClose}>Cancelar</button>
          <button className="account-danger-button" type="submit" disabled={!puedeConfirmar}>
            {enviando ? "Desactivando cuenta…" : "Desactivar cuenta"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
