import { StrictMode, type ReactNode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { consultarCuidadoCompartido } from "@/features/cuidado-compartido/api";
import { CuidadoCompartidoProvider, useCuidadoCompartido } from "@/features/cuidado-compartido/cuidado-compartido-context";
import { notificarRechazoAcceso } from "@/lib/api/rechazos-acceso";
import { bandeja, USUARIO, vinculo } from "./datos";
import { diferida } from "../mascotas/datos";
import type { Bandeja } from "@/features/cuidado-compartido/tipos";
vi.mock("@/features/cuidado-compartido/api", () => ({ consultarCuidadoCompartido: vi.fn() }));
function Lector() { const estado = useCuidadoCompartido(); return <><output>{estado.estado}:{estado.vinculos.map((v) => v.propietarioId).join(",")}</output><button onClick={() => void estado.recargar()}>Recargar</button></>; }
function Marco({ usuario = USUARIO, ruta = "/inicio", children }: { usuario?: string; ruta?: string; children: ReactNode }) {
  return <CuidadoCompartidoProvider usuarioId={usuario} ruta={ruta}>{children}</CuidadoCompartidoProvider>;
}
it("PR05: varios consumidores y disparadores comparten una sola consulta en curso", async () => {
  const pendiente = diferida<Bandeja>(); vi.mocked(consultarCuidadoCompartido).mockReturnValue(pendiente.promesa);
  render(<Marco><Lector /><Lector /></Marco>);
  await waitFor(() => expect(consultarCuidadoCompartido).toHaveBeenCalledOnce());
  act(() => { window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange")); });
  expect(consultarCuidadoCompartido).toHaveBeenCalledOnce();
  await act(async () => pendiente.resolver(bandeja([vinculo(), vinculo({ invitadoId: "ajeno" }), vinculo({ activo: false })])));
  expect(screen.getAllByText("listo:otro")).toHaveLength(2);
});
it("PR05: error termina carga, no se repite solo y permite reintentar", async () => {
  vi.mocked(consultarCuidadoCompartido).mockRejectedValueOnce(new Error("Sin red")).mockResolvedValue(bandeja());
  render(<Marco><Lector /></Marco>);
  expect(await screen.findByText("error:")).toBeDefined(); expect(consultarCuidadoCompartido).toHaveBeenCalledOnce();
  await act(async () => screen.getByRole("button").click());
  expect(screen.getByText("listo:")).toBeDefined(); expect(consultarCuidadoCompartido).toHaveBeenCalledTimes(2);
});
it("PR06: respuesta pendiente de A no alcanza a B; desmontar limpia listeners", async () => {
  const a = diferida<Bandeja>(); vi.mocked(consultarCuidadoCompartido).mockReturnValueOnce(a.promesa).mockResolvedValue(bandeja());
  const vista = render(<Marco><Lector /></Marco>);
  await waitFor(() => expect(consultarCuidadoCompartido).toHaveBeenCalledOnce());
  vista.rerender(<Marco usuario="b"><Lector /></Marco>);
  expect(await screen.findByText("listo:")).toBeDefined();
  await act(async () => a.resolver(bandeja([vinculo()])));
  expect(screen.queryByText("listo:otro")).toBeNull();
  vista.unmount(); window.dispatchEvent(new Event("focus")); notificarRechazoAcceso({ ruta: "/mascotas/m", estado: 403 });
  expect(consultarCuidadoCompartido).toHaveBeenCalledTimes(2);
});
it("PR06: cambio de ruta y rechazo revalidan; el recurso no se vuelve a mutar", async () => {
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja([vinculo()]));
  const vista = render(<Marco><Lector /></Marco>); await screen.findByText("listo:otro");
  vista.rerender(<Marco ruta="/mascotas"><Lector /></Marco>);
  await waitFor(() => expect(consultarCuidadoCompartido).toHaveBeenCalledTimes(2)); await screen.findByText("listo:otro");
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja());
  await act(async () => notificarRechazoAcceso({ ruta: "/mascotas/m", estado: 403 }));
  expect(screen.getByText("listo:")).toBeDefined(); expect(consultarCuidadoCompartido).toHaveBeenCalledTimes(3);
});

it("PR05: StrictMode no duplica la consulta antes de comenzar el envío", async () => {
  vi.mocked(consultarCuidadoCompartido).mockResolvedValue(bandeja());
  render(<StrictMode><Marco><Lector /></Marco></StrictMode>);
  await screen.findByText("listo:"); expect(consultarCuidadoCompartido).toHaveBeenCalledOnce();
});
