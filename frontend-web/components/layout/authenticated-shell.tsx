"use client";

import { type PropsWithChildren, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { construirRutaLogin } from "@/lib/auth/navegacion-auth";
import { Database, PawPrint } from "lucide-react";

import { CuidadoCompartidoProvider, useCuidadoCompartido } from "@/features/cuidado-compartido/cuidado-compartido-context";
import { obtenerPerfilSobreMascota } from "@/features/permissions/permisos-mascota";
import { EstadoPermisos } from "@/features/permissions/estado-permisos";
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
    if (status !== "loading" && status !== "authenticated") router.replace(construirRutaLogin(window.location.pathname + window.location.search + window.location.hash));
  }, [router, status]);

  if (status !== "authenticated") return <AuthScreen />;
  return <ContenidoAutenticado>{children}</ContenidoAutenticado>;
}

function ContenidoAutenticado({ children }: PropsWithChildren) {
  const { user } = useAuth();
  const ruta = usePathname();
  if (!user) return null;
  return <CuidadoCompartidoProvider usuarioId={user.idUsuario} ruta={ruta}><DatosAutenticados>{children}</DatosAutenticados></CuidadoCompartidoProvider>;
}

function DatosAutenticados({ children }: PropsWithChildren) {
  const { user } = useAuth();
  const pathname = usePathname();
  // Los controladores y sus datos pertenecen al árbol privado. Al cerrar la sesión
  // se desmontan por completo, incluidas sus referencias y actualizaciones pendientes.
  const cuidado = useCuidadoCompartido();
  const originales = usePets(true);
  const propietariosConocidos = useRef(new Map<string, string>());
  for (const pet of originales.pets) propietariosConocidos.current.set(pet.idMascota, pet.propietarioId);
  const idsVisibles = originales.pets.filter((pet) => !cuidado.consultado || obtenerPerfilSobreMascota(user?.idUsuario, pet, cuidado.vinculos) !== "sinAcceso").map((pet) => pet.idMascota);
  const claveVisibles = JSON.stringify(idsVisibles);
  // Una consulta con los mismos permisos no cambia la colección y no recarga módulos.
  const mascotasVisibles = useMemo(() => {
    const ids = new Set<string>(JSON.parse(claveVisibles));
    return originales.pets.filter((pet) => ids.has(pet.idMascota));
  }, [originales.pets, claveVisibles]);
  const petsController = { ...originales, pets: mascotasVisibles };
  const firmaVinculos = JSON.stringify([cuidado.vinculos.map((v) => [v.propietarioId, v.perfil]).sort(), cuidado.revisionMascotas ?? 0]);
  const firmaAnterior = useRef<string | null>(null);
  useEffect(() => {
    if (!cuidado.consultado) return;
    if (firmaAnterior.current !== null && firmaAnterior.current !== firmaVinculos) void originales.reload();
    firmaAnterior.current = firmaVinculos;
  }, [cuidado.consultado, firmaVinculos, originales.reload]);
  const albumsOriginales = useAlbums(true, `${user?.idUsuario}:${firmaVinculos}`);
  const remindersOriginales = useReminders(true, petsController);
  const clinicosOriginales = useClinicalEvents(true, petsController);
  const visible = (mascotaId: string) => {
    const propietarioId = propietariosConocidos.current.get(mascotaId);
    // Un álbum histórico puede referirse a una mascota eliminada y seguir siendo consultable.
    return !cuidado.consultado || !propietarioId || obtenerPerfilSobreMascota(user?.idUsuario, { idMascota: mascotaId, propietarioId }, cuidado.vinculos) !== "sinAcceso";
  };
  const albumsController = { ...albumsOriginales, albums: albumsOriginales.albums.filter((a) => !cuidado.consultado || obtenerPerfilSobreMascota(user?.idUsuario, { idMascota: a.mascotaId, propietarioId: a.propietarioId }, cuidado.vinculos) !== "sinAcceso") };
  const remindersController = { ...remindersOriginales, reminders: remindersOriginales.reminders.filter((a) => visible(a.mascotaId)) };
  const clinicalEventsController = { ...clinicosOriginales, events: clinicosOriginales.events.filter((a) => visible(a.mascotaId)) };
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
                    const active = pathname === href || pathname.startsWith(`${href}/`)
                      || (href === "/cuidadores" && pathname === "/cuidado-compartido");
                    return <Link key={href} className={active ? "active" : ""} href={href} aria-current={active ? "page" : undefined}><Icon />{label}</Link>;
                  })}
                </nav>
                <div className="side-tip"><Database /><b>Datos sincronizados</b><p>Mascotas, recordatorios, historiales y álbumes se cargan desde tu cuenta.</p></div>
              </aside>
              <section className="app-content"><EstadoPermisos silencioso={cuidado.actualizacionSilenciosa} />{children}</section>
              <BottomNav />
            </main>
          </ClinicalEventsProvider>
        </RemindersProvider>
      </AlbumsProvider>
    </PetsProvider>
  );
}
