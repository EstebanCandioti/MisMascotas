"use client";

import { useRef, useState, type FormEvent } from "react";
import { getApiErrorMessage } from "@/lib/api/api-error";
import { DialogoCuidado } from "./dialogo-cuidado";
import type { NuevaInvitacion, PerfilCompartido } from "./tipos";

export function InvitacionFormDialog({ ocupado, habilitado, cerrar, enviar }: {
  ocupado: boolean; habilitado: boolean; cerrar: () => void; enviar: (solicitud: NuevaInvitacion) => Promise<boolean>;
}) {
  const [email, setEmail] = useState("");
  const [perfil, setPerfil] = useState<PerfilCompartido>("Familia");
  const [error, setError] = useState("");
  const enviando = useRef(false);
  async function enviarFormulario(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando.current || ocupado || !habilitado) return;
    enviando.current = true;
    setError("");
    try { if (await enviar({ emailInvitado: email.trim(), perfil })) cerrar(); }
    catch (causa) { setError(getApiErrorMessage(causa)); }
    finally { enviando.current = false; }
  }
  return <DialogoCuidado titulo="Invitar a alguien" ocupado={ocupado} cerrar={cerrar}>
    <form className="modal-form" onSubmit={(evento) => void enviarFormulario(evento)}>
      <p>Compartís el cuidado de tus mascotas. La persona debe tener una cuenta registrada y activa.</p>
      <label>Email<input type="email" name="emailInvitado" autoComplete="email" required maxLength={255}
        autoFocus value={email} onChange={(evento) => setEmail(evento.target.value)} disabled={ocupado} /></label>
      <label>Perfil<select name="perfil" value={perfil} onChange={(evento) => setPerfil(evento.target.value as PerfilCompartido)} disabled={ocupado}>
        <option value="Familia">Familia</option><option value="Cuidador">Cuidador</option>
      </select></label>
      <p className="form-hint">Familia puede gestionar eventos clínicos y recordatorios. Cuidador puede consultar y confirmar recordatorios del día. Solo vos podés editar o eliminar el perfil de tus mascotas.</p>
      {!habilitado && <p className="form-hint">No hay cupo disponible o necesitamos actualizarlo antes de enviar.</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="modal-actions"><button type="button" disabled={ocupado} onClick={cerrar}>Cancelar</button>
        <button type="submit" disabled={ocupado || !habilitado}>{ocupado ? "Enviando…" : "Enviar invitación"}</button></div>
    </form>
  </DialogoCuidado>;
}
