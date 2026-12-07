import type { PropsWithChildren } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CuidadoCompartidoProvider } from "@/features/cuidado-compartido/cuidado-compartido-context";
import { consultarCuidadoCompartido } from "@/features/cuidado-compartido/api";
import { usePermisosMascota } from "@/features/permissions/use-permisos-mascota";
import { bandeja, USUARIO, vinculo } from "./datos";
import { diferida } from "../mascotas/datos";
import type { Bandeja } from "@/features/cuidado-compartido/tipos";
vi.mock("@/features/auth/auth-context", () => ({ useAuth: () => ({ user: { idUsuario: USUARIO, esPremium: false } }) }));
vi.mock("@/features/cuidado-compartido/api", () => ({ consultarCuidadoCompartido: vi.fn() }));
const ajena = { idMascota: "m", propietarioId: "otro" };
function Marco({ children }: PropsWithChildren) { return <CuidadoCompartidoProvider usuarioId={USUARIO} ruta="/inicio">{children}</CuidadoCompartidoProvider>; }
it("PR07: dueño conserva permisos si falla vínculos; el hook no hace otra consulta", async () => {
  vi.mocked(consultarCuidadoCompartido).mockRejectedValue(new Error("Sin red"));
  const { result } = renderHook(() => usePermisosMascota({ ...ajena, propietarioId: USUARIO }), { wrapper: Marco });
  expect(result.current.puedeEditarPerfil).toBe(true);
  await waitFor(() => expect(consultarCuidadoCompartido).toHaveBeenCalledOnce());
  expect(result.current.error).toBeNull(); expect(result.current.cargando).toBe(false);
});
it("PR07: carga distinta de sin acceso y actualización Familia a Cuidador", async () => {
  const pendiente = diferida<Bandeja>(); vi.mocked(consultarCuidadoCompartido).mockReturnValueOnce(pendiente.promesa).mockResolvedValue(bandeja([vinculo({ perfil: "Cuidador" })]));
  const { result } = renderHook(() => usePermisosMascota(ajena), { wrapper: Marco });
  expect(result.current.cargando).toBe(true); expect(result.current.accesoRevocado).toBe(false); expect(result.current.puedeGestionarSalud).toBe(false);
  await act(async () => pendiente.resolver(bandeja([vinculo()])));
  expect(result.current.perfil).toBe("familiar"); expect(result.current.puedeGestionarSalud).toBe(true);
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(result.current.perfil).toBe("cuidador"); expect(result.current.puedeGestionarSalud).toBe(false); expect(result.current.puedeConsultar).toBe(true);
});
it("PR07: error de revalidación conserva lectura previa, suspende escritura y no inventa revocación", async () => {
  vi.mocked(consultarCuidadoCompartido).mockResolvedValueOnce(bandeja([vinculo()])).mockRejectedValue(new Error("Sin red"));
  const { result } = renderHook(() => usePermisosMascota(ajena), { wrapper: Marco });
  await waitFor(() => expect(result.current.puedeGestionarSalud).toBe(true));
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(result.current.error?.message).toBe("Sin red"); expect(result.current.puedeConsultar).toBe(true); expect(result.current.puedeGestionarSalud).toBe(false); expect(result.current.accesoRevocado).toBe(false);
});
