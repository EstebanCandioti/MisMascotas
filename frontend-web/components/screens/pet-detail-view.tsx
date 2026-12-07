"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Album, Pencil, Trash2, Weight } from "lucide-react";

import { Card, EmptyState, Header } from "@/components/layout/app-navigation";
import { usePermisosMascota } from "@/features/permissions/use-permisos-mascota";
import { ApiError } from "@/lib/api/api-error";
import { ClinicalHistory } from "@/features/clinical-events/clinical-history";
import type { ClinicalEventsController } from "@/features/clinical-events/use-clinical-events";
import { PetFormDialog } from "@/features/pets/pet-form-dialog";
import { PetAvatar, petAgeLabel, petSummary } from "@/features/pets/pet-presentation";
import type { Pet, PetRequest } from "@/features/pets/types";
import type { PetsController } from "@/features/pets/use-pets";
import { getApiErrorMessage } from "@/lib/api/api-error";

export function PetDetailView({ id, controller, clinicalEventsController }: { id: string; controller: PetsController; clinicalEventsController: ClinicalEventsController }) {
  const router = useRouter();
  const requestPet = controller.loadPet;
  const [detalle, setDetalle] = useState<Pet | null>(() => controller.pets.find((item) => item.idMascota === id) ?? null);
  // La ruta determina qué información puede mostrarse, incluso antes del efecto.
  const pet = detalle?.idMascota === id ? detalle : null;
  const consultaActual = useRef<AbortController | null>(null);
  const invalidarLectura = useCallback(() => {
    const anterior = consultaActual.current;
    consultaActual.current = null;
    anterior?.abort();
  }, []);
  const permisos = usePermisosMascota(pet?.idMascota === id ? pet : undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [toast, setToast] = useState("");

  const loadPet = useCallback(async () => {
    invalidarLectura();
    const consulta = new AbortController();
    consultaActual.current = consulta;
    // La identidad protege también si el transporte ignora el aborto.
    const sigueVigente = () => consultaActual.current === consulta && !consulta.signal.aborted;
    setLoading(true);
    setError("");
    try {
      const resultado = await requestPet(id, consulta.signal);
      if (sigueVigente()) setDetalle(resultado);
    } catch (caught) {
      if (!sigueVigente()) return;
      if (caught instanceof ApiError && (caught.status === 403 || caught.status === 404)) setDetalle(null);
      setError(getApiErrorMessage(caught));
    } finally {
      if (sigueVigente()) {
        setLoading(false);
        consultaActual.current = null;
      }
    }
  }, [id, requestPet, invalidarLectura]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void loadPet();
    });
    return () => {
      active = false;
      invalidarLectura();
    };
  }, [loadPet, invalidarLectura]);

  const refreshedPet = controller.pets.find((item) => item.idMascota === id);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active && refreshedPet) setDetalle(refreshedPet);
    });
    return () => { active = false; };
  }, [refreshedPet]);

  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  };

  // El perfil pertenece al dueño; compartir permite otras acciones sobre la mascota.
  const esPropietario = permisos.puedeEditarPerfil;

  const updatePet = async (request: PetRequest) => {
    if (!esPropietario) throw new Error("Solo el propietario puede editar esta mascota.");
    const updated = await controller.updatePet(id, request);
    setDetalle(updated);
    setEditing(false);
    notify("Mascota actualizada correctamente");
  };

  const removePet = async () => {
    if (!esPropietario) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await controller.deletePet(id);
      router.replace("/mascotas");
    } catch (caught) {
      setDeleteError(getApiErrorMessage(caught));
      setDeleting(false);
    }
  };

  if (permisos.accesoRevocado) return <EmptyState icon={<span>!</span>} title="Acceso no disponible" description="Ya no tenés acceso compartido a esta mascota." action={<Link href="/mascotas">Volver a mascotas</Link>} />;

  if (loading && !pet) return <><Header title="Mascota" subtitle="Detalle de mascota" onBack={() => router.back()} /><EmptyState icon={<span className="pet-loader" />} title="Cargando mascota" description="Estamos obteniendo su información." /></>;

  if (!pet) return <><Header title="Mascota" subtitle="Detalle de mascota" onBack={() => router.back()} /><EmptyState icon={<span>!</span>} title="No pudimos cargar la mascota" description={error || "La mascota no está disponible."} action={<div className="empty-state-actions"><button className="secondary-action" onClick={() => void loadPet()}>Reintentar</button><Link className="secondary-action" href="/mascotas">Volver al listado</Link></div>} /></>;

  const age = petAgeLabel(pet);
  return (
    <>
      <Header title={pet.nombre} subtitle="Detalle de mascota" onBack={() => router.back()} action={esPropietario && <button className="icon-btn" onClick={() => setEditing(true)} aria-label="Editar mascota"><Pencil /></button>} />
      {loading && <p className="pet-inline-status" role="status">Actualizando información…</p>}
      {error && <p className="auth-error pet-detail-error" role="alert">{error} <button type="button" onClick={() => void loadPet()}>Reintentar</button></p>}
      <div className="profile-hero"><PetAvatar pet={pet} size="lg" /><h2>{pet.nombre}</h2><p>{petSummary(pet)}</p></div>
      <div className="pet-detail-grid">
        <Card className="metric-card"><div><span>Peso actual</span><strong>{pet.pesoActual !== null ? `${pet.pesoActual} kg` : "No informado"}</strong></div><Weight /></Card>
        <Card>
          <div className="pet-detail-field"><span>Especie</span><strong>{pet.especie}</strong></div>
          <div className="pet-detail-field"><span>Raza</span><strong>{pet.raza || "No informada"}</strong></div>
          <div className="pet-detail-field"><span>Edad</span><strong>{age || "No informada"}</strong></div>
          {pet.fechaNacimiento && <div className="pet-detail-field"><span>Fecha de nacimiento</span><strong>{pet.fechaNacimiento}{pet.fechaAproximada ? " (aproximada)" : ""}</strong></div>}
        </Card>
        {pet.notas && <Card><div className="pet-detail-field"><span>Notas</span><p>{pet.notas}</p></div></Card>}
      </div>
      <ClinicalHistory pet={pet} petId={pet.idMascota} petName={pet.nombre} controller={clinicalEventsController} />
      <div className="integration-links pet-album-access">
        <Link href={`/albumes?mascotaId=${pet.idMascota}`}><Album /> Ver álbumes de {pet.nombre}</Link>
      </div>
      {esPropietario && <div className="pet-detail-actions"><button className="secondary-action" onClick={() => setEditing(true)}><Pencil /> Editar mascota</button><button className="danger-action" onClick={() => { setDeleteError(""); setConfirmDelete(true); }}><Trash2 /> Eliminar mascota</button></div>}
      {esPropietario && editing && <PetFormDialog pet={pet} onClose={() => setEditing(false)} onSave={updatePet} />}
      {esPropietario && confirmDelete && <div className="modal-backdrop" onMouseDown={() => !deleting && setConfirmDelete(false)}><section className="modal confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-pet-title" onMouseDown={(event) => event.stopPropagation()}><header><div><span className="eyebrow">CONFIRMAR ACCIÓN</span><h2 id="delete-pet-title">Eliminar a {pet.nombre}</h2></div></header><p>Esta acción quitará la mascota de tu listado.</p><p>Las personas con las que compartiste esta mascota también perderán el acceso a ella.</p>{deleteError && <p className="auth-error" role="alert">{deleteError}</p>}<div className="modal-actions"><button type="button" onClick={() => setConfirmDelete(false)} disabled={deleting}>Cancelar</button><button className="danger-action" type="button" onClick={() => void removePet()} disabled={deleting}>{deleting ? "Eliminando…" : "Eliminar"}</button></div></section></div>}
      {toast && <div className="toast" role="status"><span>✓</span>{toast}</div>}
    </>
  );
}
