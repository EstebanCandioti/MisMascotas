import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "@/features/auth/auth-context";
import { AuthScreen } from "@/components/auth/auth-screen";
import * as autenticacion from "@/features/auth/api";
import { apiRequest } from "@/lib/api/api-client";
import { readPreAuth, readSession, savePreAuth, saveSession } from "@/lib/auth/session-storage";

vi.mock("@/features/auth/api", async (importarOriginal) => ({
  ...await importarOriginal<typeof import("@/features/auth/api")>(),
  getCurrentUser: vi.fn(), logoutSession: vi.fn(),
}));

const perfil = { idUsuario: "qa", nombre: "QA", email: "qa@prueba.local", esPremium: false };
beforeEach(() => {
  vi.mocked(autenticacion.getCurrentUser).mockReset().mockResolvedValue(perfil);
  vi.mocked(autenticacion.logoutSession).mockReset().mockResolvedValue(undefined);
  saveSession({ accessToken: "acceso-qa", refreshToken: "refresh-qa", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" });
});

it("la finalización borra solo autenticación y deja un aviso de éxito, sin POST logout", async () => {
  savePreAuth({ token: "pre", tipo: "Bearer", mensaje: "Pendiente", reenvioDisponibleEn: Date.now() + 60000, intentosRestantes: 3 });
  sessionStorage.setItem("preferencia-ajena", "conservar");
  const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
  await waitFor(() => expect(result.current.user).toEqual(perfil));
  act(() => result.current.finalizarSesionPorDesactivacion());
  expect(readSession()).toBeNull();
  expect(readPreAuth()).toBeNull();
  expect(sessionStorage.getItem("preferencia-ajena")).toBe("conservar");
  expect(result.current.user).toBeNull();
  expect(result.current.status).toBe("anonymous");
  expect(result.current.reenvioDisponibleEn).toBeNull();
  expect(result.current.intentosRestantes).toBeNull();
  expect(result.current.notice).toBe("Tu cuenta fue desactivada.");
  expect(result.current.tipoAviso).toBe("exito");
  expect(autenticacion.logoutSession).not.toHaveBeenCalled();
});

it("una respuesta tardía de perfil no recupera el usuario después de desactivar", async () => {
  let resolver!: (valor: typeof perfil) => void;
  vi.mocked(autenticacion.getCurrentUser).mockReturnValueOnce(new Promise((resolve) => { resolver = resolve; }));
  const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
  await waitFor(() => expect(result.current.status).toBe("authenticated"));
  act(() => result.current.finalizarSesionPorDesactivacion());
  await act(async () => resolver(perfil));
  expect(result.current.user).toBeNull();
  expect(result.current.status).toBe("anonymous");
});

it("un 401 tardío no reemplaza el éxito por un aviso de sesión vencida", async () => {
  let resolver!: (valor: Response) => void;
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => { resolver = resolve; })));
  const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
  await waitFor(() => expect(result.current.user).toEqual(perfil));
  const respuesta = apiRequest("/consulta-tardia", { authenticated: true }).catch((error: unknown) => error);
  await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  act(() => result.current.finalizarSesionPorDesactivacion());
  await act(async () => { resolver(new Response(null, { status: 401 })); await respuesta; });
  expect(result.current.tipoAviso).toBe("exito");
  expect(result.current.notice).toBe("Tu cuenta fue desactivada.");
});

it("el login muestra el resultado como éxito y no como error", async () => {
  function PantallaDePrueba() {
    const { finalizarSesionPorDesactivacion } = useAuth();
    return <><button onClick={finalizarSesionPorDesactivacion}>Finalizar prueba</button><AuthScreen /></>;
  }
  render(<AuthProvider><PantallaDePrueba /></AuthProvider>);
  await waitFor(() => expect(autenticacion.getCurrentUser).toHaveBeenCalled());
  act(() => screen.getByRole("button", { name: "Finalizar prueba" }).click());
  const aviso = screen.getByRole("status");
  expect(aviso.textContent).toBe("Tu cuenta fue desactivada.");
  expect(aviso.className).toBe("auth-success");
});
