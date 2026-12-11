vi.mock("@/features/cuidado-compartido/api", () => ({ consultarCuidadoCompartido: vi.fn(async () => ({ cuidadosRecibidos: [] })) }));
import { type ComponentProps } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "@/features/auth/auth-context";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { usePetsController } from "@/features/pets/pets-context";
import { useAlbumsController } from "@/features/albums/albums-context";
import { useRemindersController } from "@/features/reminders/reminders-context";
import { useClinicalEventsController } from "@/features/clinical-events/clinical-events-context";
import * as autenticacion from "@/features/auth/api";
import * as mascotasApi from "@/features/pets/api";
import * as albumesApi from "@/features/albums/api";
import { saveSession } from "@/lib/auth/session-storage";
import { album, evento, mascota, recordatorio } from "../compartido/datos";

vi.mock("next/navigation", () => ({ usePathname: () => "/configuracion", useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ children, ...propiedades }: ComponentProps<"a">) => <a {...propiedades}>{children}</a> }));
vi.mock("@/features/auth/api", () => ({ getCurrentUser: vi.fn(), login: vi.fn(), register: vi.fn(), verifyCode: vi.fn(), refreshAuthSession: vi.fn(), logoutSession: vi.fn(), reenviarCodigo: vi.fn(), obtenerEstadoCodigo: vi.fn() }));
vi.mock("@/features/pets/api", () => ({ listPets: vi.fn() }));
vi.mock("@/features/albums/api", () => ({ getAlbum: vi.fn(async () => album), listAlbums: vi.fn() }));
vi.mock("@/features/reminders/api", () => ({ listRemindersByPet: vi.fn(async () => [recordatorio]) }));
vi.mock("@/features/clinical-events/api", () => ({ listClinicalEventsByPet: vi.fn(async () => [evento]) }));

it("el 204 descarta los contextos privados y una respuesta antigua no se filtra a otra cuenta", async () => {
  const sesion = { accessToken: "acceso-a", refreshToken: "refresh-a", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" };
  saveSession(sesion);
  vi.mocked(autenticacion.getCurrentUser).mockResolvedValue({ idUsuario: "a", nombre: "Cuenta A", email: "a@prueba.local", esPremium: false });
  vi.mocked(mascotasApi.listPets).mockResolvedValueOnce([mascota({ propietarioId: "a" })]).mockResolvedValue([]);
  let completarAlbumes!: (valor: typeof album[]) => void;
  vi.mocked(albumesApi.listAlbums).mockReturnValueOnce(new Promise((resolve) => { completarAlbumes = resolve; })).mockResolvedValue([]);
  let acciones!: ReturnType<typeof useAuth>;

  function DatosPrivados() {
    const mascotas = usePetsController();
    const albumes = useAlbumsController();
    const recordatorios = useRemindersController();
    const eventos = useClinicalEventsController();
    return <section aria-label="Datos privados">
      <p>Mascotas: {mascotas.pets.length}</p><p>Álbumes: {albumes.albums.length}</p>
      <p>Recordatorios: {recordatorios.reminders.length}</p><p>Eventos: {eventos.events.length}</p>
      {albumes.albums.map((elemento) => <p key={elemento.idAlbum}>{elemento.nombre}</p>)}
    </section>;
  }
  function Aplicacion() {
    acciones = useAuth();
    return <AuthenticatedShell><DatosPrivados /></AuthenticatedShell>;
  }
  render(<AuthProvider><Aplicacion /></AuthProvider>);
  await waitFor(() => expect(screen.getByText("Mascotas: 1")).toBeTruthy());
  await waitFor(() => expect(screen.getByText("Recordatorios: 1")).toBeTruthy());
  await waitFor(() => expect(screen.getByText("Eventos: 1")).toBeTruthy());
  await waitFor(() => expect(albumesApi.listAlbums).toHaveBeenCalledOnce());

  // La API ya confirmó el 204: se ejecuta su finalización local.
  act(() => acciones.finalizarSesionPorDesactivacion());
  expect(screen.queryByRole("region", { name: "Datos privados" })).toBeNull();
  expect(screen.getByText("Tu cuenta fue desactivada.")).toBeTruthy();

  // Otra cuenta inicia sesión antes de que llegue la respuesta pendiente de A.
  vi.mocked(autenticacion.login).mockResolvedValue({ token: "pre-b", tipo: "Bearer", mensaje: "Código enviado", reenvioDisponibleEnSegundos: 60, intentosRestantes: 5 });
  vi.mocked(autenticacion.verifyCode).mockResolvedValue({ ...sesion, accessToken: "acceso-b", refreshToken: "refresh-b" });
  vi.mocked(autenticacion.getCurrentUser).mockResolvedValue({ idUsuario: "b", nombre: "Cuenta B", email: "b@prueba.local", esPremium: false });
  await act(async () => acciones.login({ email: "b@prueba.local", password: "solo-prueba" }));
  await act(async () => acciones.verifyCode("123456"));
  await waitFor(() => expect(screen.getByText("Mascotas: 0")).toBeTruthy());
  await act(async () => completarAlbumes([{ ...album, nombre: "Álbum privado de A" }]));
  expect(screen.getByText("Álbumes: 0")).toBeTruthy();
  expect(screen.getByText("Recordatorios: 0")).toBeTruthy();
  expect(screen.getByText("Eventos: 0")).toBeTruthy();
  expect(screen.queryByText("Álbum privado de A")).toBeNull();
});
