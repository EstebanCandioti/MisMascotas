"use client";

import { useState } from "react";
import { CheckCircle2, Circle } from "lucide-react";

import { usePermisosMascota } from "@/features/permissions/use-permisos-mascota";
import type { Pet } from "@/features/pets/types";
import { isReminderConfirmed } from "@/features/reminders/mappers";
import type { Reminder } from "@/features/reminders/types";
import type { RemindersController } from "@/features/reminders/use-reminders";
import { getApiErrorMessage } from "@/lib/api/api-error";

type ReminderConfirmationButtonProps = {
  pet: Pet | undefined;
  reminder: Reminder;
  controller: RemindersController;
  compact?: boolean;
  onChanged?: (reminder: Reminder) => void;
};

export function ReminderConfirmationButton({ pet, reminder, controller, compact = false, onChanged }: ReminderConfirmationButtonProps) {
  const permisos = usePermisosMascota(pet);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const confirmed = isReminderConfirmed(reminder);
  const permitido = confirmed ? permisos.puedeDesconfirmarRecordatorio : permisos.puedeConfirmarRecordatorio && reminder.puedeConfirmar;
  const actionLabel = confirmed ? "Desconfirmar" : "Confirmar";

  const toggleConfirmation = async () => {
    if (!permitido || pending) return;
    setPending(true);
    setError("");
    try {
      const updated = confirmed
        ? await controller.unconfirmReminder(reminder.idRecordatorio, ...(reminder.idOcurrencia ? [reminder.idOcurrencia] : []))
        : await controller.confirmReminder(reminder.idRecordatorio, ...(reminder.idOcurrencia ? [reminder.idOcurrencia] : []));
      onChanged?.(updated);
    } catch (caught) {
      setError(getApiErrorMessage(caught));
    } finally {
      setPending(false);
    }
  };

  if (!permitido) return <span className="reminder-confirmation-status">{confirmed ? "Confirmado" : "Pendiente"}</span>;

  return (
    <div className={`reminder-confirmation${compact ? " reminder-confirmation-compact" : ""}`}>
      <button
        className="reminder-confirm-button"
        type="button"
        disabled={pending}
        onClick={() => void toggleConfirmation()}
        aria-label={`${actionLabel} ${reminder.titulo}`}
        aria-pressed={confirmed}
      >
        {confirmed ? <CheckCircle2 /> : <Circle />}
        <span>{pending ? "Guardando…" : actionLabel}</span>
      </button>
      {error && <span className="reminder-confirm-error" role="alert">{error}</span>}
    </div>
  );
}
