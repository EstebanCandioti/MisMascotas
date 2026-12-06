"use client";

import { useState } from "react";

import { SettingsView } from "@/components/screens/settings-view";
import { DesactivarCuentaDialog } from "@/features/account/desactivar-cuenta-dialog";
import { useAuth } from "@/features/auth/auth-context";

export default function SettingsPage() {
  const { logout } = useAuth();
  const [dialogoAbierto, setDialogoAbierto] = useState(false);
  return (
    <>
      <SettingsView logout={() => void logout()} onDesactivarCuenta={() => setDialogoAbierto(true)} />
      {dialogoAbierto && <DesactivarCuentaDialog onClose={() => setDialogoAbierto(false)} />}
    </>
  );
}
