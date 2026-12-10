"use client";

import { useRef, useState } from "react";
import { getApiErrorMessage } from "@/lib/api/api-error";
import { DialogoCuidado } from "./dialogo-cuidado";
import type { AccionCuidado } from "./use-gestion-cuidado";

export type ConfirmacionCuidado = { accion: AccionCuidado; id: string; nombre: string };
const textos = {
  aceptar: ["Aceptar invitación", "Vas a poder acceder a las mascotas de esta persona con el perfil ofrecido."],
  rechazar: ["Rechazar invitación", "Esta invitación no te dará acceso a sus mascotas."],
  cancelar: ["Cancelar invitación", "La persona ya no podrá aceptar esta invitación y se liberará el lugar reservado."],
  quitar: ["Quitar acceso", "Esta persona perderá el acceso compartido a tus mascotas y sus datos."],
  salir: ["Dejar de participar", "Vas a perder el acceso a las mascotas y los datos que esta persona compartió con vos."],
};
export function ConfirmacionCuidadoDialog({ seleccion, ocupado, cerrar, confirmar }: {
  seleccion: ConfirmacionCuidado; ocupado: boolean; cerrar: () => void; confirmar: () => Promise<boolean>;
}) {
  const [error, setError] = useState("");
  const enCurso = useRef(false);
  const [titulo, descripcion] = textos[seleccion.accion];
  async function ejecutar() {
    if (enCurso.current || ocupado) return;
    enCurso.current = true;
    setError("");
    try { if (await confirmar()) cerrar(); }
    catch (causa) { setError(getApiErrorMessage(causa)); }
    finally { enCurso.current = false; }
  }
  return <DialogoCuidado titulo={titulo!} ocupado={ocupado} cerrar={cerrar} confirmacion>
    <p><strong>{seleccion.nombre}</strong></p><p>{descripcion}</p>
    {error && <p className="auth-error" role="alert">{error}</p>}
    <div className="modal-actions"><button type="button" onClick={cerrar} disabled={ocupado}>Volver</button>
      <button type="button" className={seleccion.accion === "aceptar" ? "" : "danger-action"} onClick={() => void ejecutar()} disabled={ocupado}>{ocupado ? "Procesando…" : titulo}</button></div>
  </DialogoCuidado>;
}
