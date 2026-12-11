"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Album as AlbumIcon, Image as ImageIcon, Plus, RefreshCw } from "lucide-react";

import { useConsultaPermisos } from "@/features/permissions/use-permisos-mascota";
import { Card, EmptyState, Header } from "@/components/layout/app-navigation";
import { etiquetarMascotas } from "@/features/albums/etiquetas-mascotas";
import { AlbumFormDialog } from "@/features/albums/album-form-dialog";
import { useAlbumsController } from "@/features/albums/albums-context";
import type { AlbumRequest } from "@/features/albums/types";
import { usePetsController } from "@/features/pets/pets-context";

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Fecha no disponible" : new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" }).format(date);
}

export function AlbumsView() {
  const searchParams = useSearchParams();
  const requestedPetId = searchParams.get("mascotaId") ?? "";
  const albumsController = useAlbumsController();
  const petsController = usePetsController();
  const { consultar } = useConsultaPermisos();
  const eliminadas = new Set(albumsController.albums.flatMap((album) => album.mascotas.filter((mascota) => mascota.mascotaEliminada).map((mascota) => mascota.mascotaId)));
  const aptas = petsController.pets.filter((pet) => !eliminadas.has(pet.idMascota) && consultar(pet).puedeGestionarMultimedia);
  const propietarioSinPremium = [...petsController.pets, ...albumsController.albums.map((album) => ({ idMascota: album.mascotaId, propietarioId: album.propietarioId }))].some((pet) => {
    const permisos = consultar(pet);
    return permisos.perfil === "propietario" && !permisos.puedeGestionarMultimedia;
  });
  const [selectedPetId, setSelectedPetId] = useState(requestedPetId);
  const [creating, setCreating] = useState(false);
  const [toast, setToast] = useState("");
  const hayAptas = aptas.length > 0;
  useEffect(() => { if (!hayAptas) setCreating(false); }, [hayAptas]);
  const filtros = useMemo(() => {
    const mascotas = new Map(petsController.pets.map((pet) => [pet.idMascota, { idMascota: pet.idMascota, nombre: pet.nombre, eliminada: false }]));
    for (const album of albumsController.albums) for (const mascota of album.mascotas) {
      mascotas.set(mascota.mascotaId, { idMascota: mascota.mascotaId, nombre: mascota.nombreMascota, eliminada: mascota.mascotaEliminada });
    }
    return etiquetarMascotas([...mascotas.values()].map((pet) => ({ ...pet, mascotaId: pet.idMascota, nombreMascota: pet.nombre })));
  }, [petsController.pets, albumsController.albums]);
  const recargar = albumsController.reload;
  useEffect(() => { void recargar(); }, [recargar]);
  const visibleAlbums = selectedPetId
    ? albumsController.albums.filter((album) => album.mascotas.some((mascota) => mascota.mascotaId === selectedPetId))
    : albumsController.albums;

  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  };

  const createAlbum = async (request: AlbumRequest) => {
    if (!request.mascotaIds.length || !request.mascotaIds.every((id) => aptas.some((pet) => pet.idMascota === id))) throw new Error("No tenés permiso para crear un álbum de esta mascota.");
    await albumsController.createAlbum(request);
    setCreating(false);
    setSelectedPetId(request.mascotaIds.length === 1 ? request.mascotaIds[0]! : "");
    notify("Álbum creado correctamente");
  };

  const headerAction = aptas.length > 0
    ? <button className="icon-btn" onClick={() => setCreating(true)} aria-label="Crear álbum"><Plus /></button>
    : undefined;

  return (
    <>
      <Header title="Álbumes" subtitle="Tus recuerdos favoritos" action={headerAction} />
      {filtros.length > 0 && (
        <div className="album-toolbar">
          <label>Mostrar álbumes de
            <select value={selectedPetId} onChange={(event) => setSelectedPetId(event.target.value)}>
              <option value="">Todas mis mascotas</option>
              {selectedPetId && !filtros.some((p) => p.idMascota === selectedPetId) && <option value={selectedPetId} disabled>Mascota no disponible</option>}
              {filtros.map((pet) => <option key={pet.idMascota} value={pet.idMascota}>{pet.etiqueta}{pet.eliminada ? " · Recuerdos" : ""}</option>)}
            </select>
          </label>
          {aptas.length > 0 && <button className="secondary-action" onClick={() => setCreating(true)}><Plus /> Nuevo álbum</button>}
        </div>
      )}
      {propietarioSinPremium && (
        <p className="pet-inline-status" role="note">
          Con el plan Free o vencido podés consultar y eliminar álbumes existentes. Crear o editar requiere Premium vigente.
        </p>
      )}

      {albumsController.status === "loading" && albumsController.albums.length === 0 && (
        <EmptyState icon={<span className="pet-loader" />} title="Cargando álbumes" description="Estamos obteniendo tus recuerdos." />
      )}
      {albumsController.status === "error" && albumsController.albums.length === 0 && (
        <EmptyState
          icon={<span>!</span>}
          title="No pudimos cargar los álbumes"
          description={albumsController.error?.message ?? "Ocurrió un error inesperado."}
          action={<button className="secondary-action" onClick={() => void albumsController.reload()}><RefreshCw /> Reintentar</button>}
        />
      )}
      {albumsController.status === "success" && visibleAlbums.length === 0 && (
        <EmptyState
          icon={<AlbumIcon />}
          title={selectedPetId ? "Esta mascota todavía no tiene álbumes" : "Sin álbumes"}
          description={aptas.length ? "Creá un álbum para empezar a organizar sus fotos." : "Podés consultar los recuerdos compartidos. Para crear álbumes necesitás una mascota propia y Premium."}
          action={aptas.length > 0 && <button className="secondary-action" onClick={() => setCreating(true)}><Plus /> Crear álbum</button>}
        />
      )}
      {visibleAlbums.length > 0 && (
        <div className="album-list">
          {visibleAlbums.map((album) => {
            return (
              <Link className="album-card-link" href={`/albumes/${album.idAlbum}`} key={album.idAlbum}>
                <Card>
                  <span className="album-art" aria-hidden="true"><ImageIcon /></span>
                  <div>
                    <h3>{album.nombre}</h3>
                    <p>{album.descripcion || "Sin descripción"}</p>
                    <span>{etiquetarMascotas(album.mascotas).map((mascota) => `${mascota.etiqueta}${mascota.mascotaEliminada ? " · Recuerdos" : ""}`).join(", ")}</span>
                  </div>
                  <strong>{album.cantidadFotos} {album.cantidadFotos === 1 ? "foto" : "fotos"}</strong>
                  <small>{formatDate(album.creadoEn)}</small>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
      {albumsController.status === "error" && albumsController.albums.length > 0 && (
        <p className="auth-error album-inline-error" role="alert">{albumsController.error?.message} <button type="button" onClick={() => void albumsController.reload()}>Reintentar</button></p>
      )}
      {creating && aptas.length > 0 && <AlbumFormDialog pets={aptas} initialPetId={aptas.some((p) => p.idMascota === selectedPetId) ? selectedPetId : aptas[0]?.idMascota ?? ""} onClose={() => setCreating(false)} onSave={createAlbum} />}
      {toast && <div className="toast" role="status"><span>✓</span>{toast}</div>}
    </>
  );
}
