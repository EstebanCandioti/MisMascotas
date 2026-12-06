"use client";

import { type PropsWithChildren, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Database, PawPrint } from "lucide-react";

import { AuthScreen } from "@/components/auth/auth-screen";
import { BottomNav, navigationItems } from "@/components/layout/app-navigation";
import { AlbumsProvider } from "@/features/albums/albums-context";
import { useAlbums } from "@/features/albums/use-albums";
import { useAuth } from "@/features/auth/auth-context";
import { ClinicalEventsProvider } from "@/features/clinical-events/clinical-events-context";
import { useClinicalEvents } from "@/features/clinical-events/use-clinical-events";
import { PetsProvider } from "@/features/pets/pets-context";
import { usePets } from "@/features/pets/use-pets";
import { RemindersProvider } from "@/features/reminders/reminders-context";
import { useReminders } from "@/features/reminders/use-reminders";

export function AuthenticatedShell({ children }: PropsWithChildren) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status !== "loading" && status !== "authenticated") router.replace("/login");
  }, [router, status]);

  if (status !== "authenticated") return <AuthScreen />;
  return <ContenidoAutenticado>{children}</ContenidoAutenticado>;
}

function ContenidoAutenticado({ children }: PropsWithChildren) {
  const { user } = useAuth();
  const pathname = usePathname();
  // Los controladores y sus datos pertenecen al árbol privado. Al cerrar la sesión
  // se desmontan por completo, incluidas sus referencias y actualizaciones pendientes.
  const petsController = usePets(true);
  const albumsController = useAlbums(true, petsController);
  const remindersController = useReminders(true, petsController);
  const clinicalEventsController = useClinicalEvents(true, petsController);
  const userName = user?.nombre ?? "Usuario";
  const userInitials = userName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "US";

  return (
    <PetsProvider value={petsController}>
      <AlbumsProvider value={albumsController}>
        <RemindersProvider value={remindersController}>
          <ClinicalEventsProvider value={clinicalEventsController}>
            <main className="app-shell">
              <aside className="desktop-sidebar">
                <Link className="side-logo" href="/inicio"><PawPrint /> <b>Mis Mascotas</b></Link>
                <Link className="side-user" href="/perfil"><span>{userInitials}</span><div><b>{userName}</b><small>{user?.esPremium ? "Plan Premium" : "Plan gratuito"}</small></div></Link>
                <nav aria-label="Navegación principal">
                  {navigationItems.map(({ href, label, Icon }) => {
                    const active = pathname === href || pathname.startsWith(`${href}/`);
                    return <Link key={href} className={active ? "active" : ""} href={href} aria-current={active ? "page" : undefined}><Icon />{label}</Link>;
                  })}
                </nav>
                <div className="side-tip"><Database /><b>Datos sincronizados</b><p>Mascotas, recordatorios, historiales y álbumes se cargan desde tu cuenta.</p></div>
              </aside>
              <section className="app-content">{children}</section>
              <BottomNav />
            </main>
          </ClinicalEventsProvider>
        </RemindersProvider>
      </AlbumsProvider>
    </PetsProvider>
  );
}
