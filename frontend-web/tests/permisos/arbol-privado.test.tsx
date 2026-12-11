import type { AnchorHTMLAttributes } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { usePetsController } from "@/features/pets/pets-context";
import { useAlbumsController } from "@/features/albums/albums-context";
import { useRemindersController } from "@/features/reminders/reminders-context";
import { useClinicalEventsController } from "@/features/clinical-events/clinical-events-context";
import { consultarCuidadoCompartido } from "@/features/cuidado-compartido/api";
import { listPets } from "@/features/pets/api";
import { listRemindersByPet } from "@/features/reminders/api";
import { album, evento, recordatorio } from "../compartido/datos";
import { mascota } from "../mascotas/datos";
import { bandeja, USUARIO, vinculo } from "./datos";
vi.mock("@/features/auth/auth-context", () => ({ useAuth: () => ({ status: "authenticated", user: { idUsuario: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", nombre: "QA", esPremium: false } }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/inicio", useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("next/link", () => ({ default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} /> }));
vi.mock("@/features/cuidado-compartido/api", () => ({ consultarCuidadoCompartido: vi.fn() }));
vi.mock("@/features/pets/api", () => ({ listPets: vi.fn() }));
vi.mock("@/features/albums/api", () => ({ getAlbum: vi.fn(async () => album), listAlbums: vi.fn(async () => ["propia", "compartida"].map((id) => ({ ...album, idAlbum: "album-" + id, mascotaId: id, propietarioId: id === "propia" ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" : "otro", mascotas: [{ mascotaId: id, nombreMascota: id, mascotaEliminada: false }] }))) }));
vi.mock("@/features/clinical-events/api", () => ({ listClinicalEventsByPet: vi.fn(async (id: string) => [{ ...evento, idEvento: "evento-" + id, mascotaId: id }]) }));
vi.mock("@/features/reminders/api", () => ({ listRemindersByPet: vi.fn(async (id: string) => [{ ...recordatorio, idRecordatorio: "aviso-" + id, mascotaId: id }]) }));
const propia = mascota({ idMascota: "propia", propietarioId: USUARIO });
const compartida = mascota({ idMascota: "compartida", propietarioId: "otro" });
function Colecciones() {
  const p = usePetsController(); const a = useAlbumsController(); const c = useClinicalEventsController(); const r = useRemindersController();
  return <><output data-testid="mascotas">{p.pets.map((v) => v.idMascota).join(",")}</output>
    <output data-testid="albumes">{a.albums.map((v) => v.mascotaId).join(",")}</output>
    <output data-testid="eventos">{c.events.map((v) => v.mascotaId).join(",")}</output>
    <output data-testid="recordatorios">{r.reminders.map((v) => v.mascotaId).join(",")}</output></>;
}
beforeEach(() => {
  vi.mocked(listPets).mockResolvedValue([propia, compartida]);
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja([vinculo()]));
});
async function preparar() {
  render(<AuthenticatedShell><Colecciones /></AuthenticatedShell>);
  await waitFor(() => { for (const id of ["mascotas", "albumes", "eventos", "recordatorios"]) expect(screen.getByTestId(id).textContent).toContain("compartida"); });
}
it("PR14: revocar retira todas las colecciones afectadas y conserva la mascota propia", async () => {
  await preparar();
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja());
  await act(async () => window.dispatchEvent(new Event("focus")));
  await waitFor(() => { for (const id of ["mascotas", "albumes", "eventos", "recordatorios"]) expect(screen.getByTestId(id).textContent).toBe("propia"); });
  expect(listPets).toHaveBeenCalledTimes(2);
});
it("PR06/PR15: revalidar el mismo vínculo no recarga módulos ni provoca bucles", async () => {
  await preparar(); const iniciales = vi.mocked(listRemindersByPet).mock.calls.length;
  await act(async () => window.dispatchEvent(new Event("focus")));
  await waitFor(() => expect(consultarCuidadoCompartido).toHaveBeenCalledTimes(2));
  expect(listRemindersByPet).toHaveBeenCalledTimes(iniciales);
  expect(listPets).toHaveBeenCalledOnce();
});
it("PR14: cambiar Familia por Cuidador conserva las consultas de los cuatro módulos", async () => {
  await preparar(); vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja([vinculo({ perfil: "Cuidador" })]));
  await act(async () => window.dispatchEvent(new Event("focus")));
  await waitFor(() => expect(listPets).toHaveBeenCalledTimes(2));
  for (const id of ["mascotas", "albumes", "eventos", "recordatorios"]) expect(screen.getByTestId(id).textContent).toContain("compartida");
});
