"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** El diálogo nativo mantiene el foco dentro y lo devuelve al control de origen. */
export function DialogoCuidado({ titulo, ocupado, cerrar, children, confirmacion = false }: {
  titulo: string; ocupado: boolean; cerrar: () => void; children: ReactNode; confirmacion?: boolean;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const elemento = dialogo.current;
    elemento?.showModal();
    return () => elemento?.close();
  }, []);
  return <dialog ref={dialogo} className="modal cuidado-dialogo" aria-labelledby="cuidado-dialogo-titulo"
    role={confirmacion ? "alertdialog" : "dialog"} aria-modal="true" aria-busy={ocupado}
    onCancel={(evento) => { evento.preventDefault(); if (!ocupado) cerrar(); }}
    onClick={(evento) => { if (evento.target === evento.currentTarget && !ocupado) cerrar(); }}>
    <div><header><h2 id="cuidado-dialogo-titulo">{titulo}</h2></header>{children}</div>
  </dialog>;
}
