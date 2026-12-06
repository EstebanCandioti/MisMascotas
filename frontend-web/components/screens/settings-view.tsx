import { LogOut, Settings, UserRoundX } from "lucide-react";

import { EmptyState, Header } from "@/components/layout/app-navigation";

type SettingsViewProps = { logout: () => void; onDesactivarCuenta: () => void };

export function SettingsView({ logout, onDesactivarCuenta }: SettingsViewProps) {
  return (
    <>
      <Header title="Configuración" subtitle="Cuenta y preferencias" />
      <div className="settings-list">
        <EmptyState icon={<Settings />} title="Preferencias pendientes" description="Más opciones de preferencias estarán disponibles próximamente." />
        <button className="logout" onClick={logout}><LogOut /> Cerrar sesión</button>
        <button className="account-deactivation-option" type="button" onClick={onDesactivarCuenta}>
          <UserRoundX aria-hidden="true" /> Desactivar cuenta
        </button>
      </div>
    </>
  );
}
