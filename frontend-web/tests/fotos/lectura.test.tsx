import { StrictMode, type PropsWithChildren } from "react";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useDetalleFoto } from "@/features/photos/use-detalle-foto";
import { getPhoto } from "@/features/photos/api";
import { ApiError } from "@/lib/api/api-error";
import { foto } from "../compartido/datos";
import { diferida } from "../mascotas/datos";
import type { Photo } from "@/features/photos/types";
vi.mock("@/features/photos/api", () => ({ getPhoto: vi.fn() }));
const a = { ...foto, idFoto: "a", urlArchivo: "https://imagenes.test/a.png" };
const b = { ...foto, idFoto: "b", urlArchivo: "https://imagenes.test/b.png" };
beforeEach(() => { vi.mocked(getPhoto).mockReset(); });
function iniciar() { return renderHook(() => useDetalleFoto(foto.albumId)); }
it("F01: cerrar aborta la lectura y una respuesta tardía no reabre el detalle", async () => {
  const pendiente = diferida<Photo>(); vi.mocked(getPhoto).mockReturnValue(pendiente.promesa);
  const { result } = iniciar(); let tarea!: Promise<void>;
  act(() => { tarea = result.current.abrir(a); });
  const signal = vi.mocked(getPhoto).mock.calls[0]![1]!;
  act(() => result.current.cerrar()); expect(signal.aborted).toBe(true);
  await act(async () => { pendiente.resolver(a); await tarea; });
  expect(result.current.foto).toBeNull(); expect(result.current.error).toBe(""); expect(result.current.cargando).toBe(false);
});
it("F02/F03: abrir B aborta A y su éxito/finally tardíos no terminan la carga de B", async () => {
  const primera = diferida<Photo>(); const segunda = diferida<Photo>();
  vi.mocked(getPhoto).mockReturnValueOnce(primera.promesa).mockReturnValueOnce(segunda.promesa);
  const { result } = iniciar(); let tareaA!: Promise<void>; let tareaB!: Promise<void>;
  act(() => { tareaA = result.current.abrir(a); }); const signalA = vi.mocked(getPhoto).mock.calls[0]![1]!;
  act(() => { tareaB = result.current.abrir(b); }); const signalB = vi.mocked(getPhoto).mock.calls[1]![1]!;
  expect(signalA.aborted).toBe(true); expect(signalB.aborted).toBe(false);
  await act(async () => { primera.resolver(a); await tareaA; });
  expect(result.current.foto?.idFoto).toBe("b"); expect(result.current.cargando).toBe(true);
  await act(async () => { segunda.resolver({ ...b, formato: "confirmado" }); await tareaB; });
  expect(result.current.foto?.formato).toBe("confirmado"); expect(result.current.cargando).toBe(false);
});
it.each([403,500])("F03: error tardío %s de A no modifica foto, carga o error de B", async (status) => {
  const primera = diferida<Photo>(); const segunda = diferida<Photo>();
  vi.mocked(getPhoto).mockReturnValueOnce(primera.promesa).mockReturnValueOnce(segunda.promesa);
  const { result } = iniciar(); let tareaA!: Promise<void>; let tareaB!: Promise<void>;
  act(() => { tareaA = result.current.abrir(a); }); act(() => { tareaB = result.current.abrir(b); });
  await act(async () => { primera.rechazar(new ApiError("Error anterior", { kind: "backend", status })); await tareaA; });
  expect(result.current.foto?.idFoto).toBe("b"); expect(result.current.error).toBe(""); expect(result.current.cargando).toBe(true);
  await act(async () => { segunda.resolver(b); await tareaB; });
});
it("F04: cambiar de álbum y volver no restaura el visor anterior", async () => {
  const pendiente = diferida<Photo>(); vi.mocked(getPhoto).mockReturnValue(pendiente.promesa);
  const { result, rerender } = renderHook(({ id }) => useDetalleFoto(id), { initialProps: { id: a.albumId } });
  let tarea!: Promise<void>; act(() => { tarea = result.current.abrir(a); }); const signal = vi.mocked(getPhoto).mock.calls[0]![1]!;
  rerender({ id: "otro-album" }); expect(result.current.foto).toBeNull(); expect(signal.aborted).toBe(true);
  await act(async () => { pendiente.resolver(a); await tarea; });
  rerender({ id: a.albumId }); expect(result.current.foto).toBeNull();
});
it("F04: revocar acceso aborta y recuperar acceso no reabre el visor", async () => {
  const pendiente = diferida<Photo>(); vi.mocked(getPhoto).mockReturnValue(pendiente.promesa);
  const { result, rerender } = renderHook(({ revocado }) => useDetalleFoto(a.albumId, revocado), { initialProps: { revocado: false } });
  let tarea!: Promise<void>; act(() => { tarea = result.current.abrir(a); }); const signal = vi.mocked(getPhoto).mock.calls[0]![1]!;
  rerender({ revocado: true }); expect(signal.aborted).toBe(true); expect(result.current.foto).toBeNull();
  await act(async () => { pendiente.resolver(a); await tarea; });
  rerender({ revocado: false }); expect(result.current.foto).toBeNull();
});
it("F04: desmontar aborta y la respuesta anterior no llega a un nuevo montaje", async () => {
  const pendiente = diferida<Photo>(); vi.mocked(getPhoto).mockReturnValue(pendiente.promesa);
  const { result, unmount } = iniciar(); let tarea!: Promise<void>;
  act(() => { tarea = result.current.abrir(a); }); const signal = vi.mocked(getPhoto).mock.calls[0]![1]!;
  unmount(); expect(signal.aborted).toBe(true);
  const nuevo = iniciar(); await act(async () => { pendiente.resolver(a); await tarea; }); expect(nuevo.result.current.foto).toBeNull();
});
it.each([403,404,500,"red"] as const)("F05: error vigente %s mantiene el comportamiento esperado", async (caso) => {
  const error = caso === "red" ? new Error("Sin red") : new ApiError("Rechazo vigente", { kind: "backend", status: caso });
  vi.mocked(getPhoto).mockRejectedValue(error); const { result } = iniciar();
  await act(async () => result.current.abrir(a));
  expect(result.current.cargando).toBe(false); expect(result.current.error).toBe(error.message);
  expect(result.current.foto).toEqual(caso === 403 || caso === 404 ? null : a);
});
it("F05: transporte que respeta abort no muestra una alerta al cerrar", async () => {
  vi.mocked(getPhoto).mockImplementation((...[, signal]) => new Promise((...[, reject]) => signal!.addEventListener("abort", () => reject(signal!.reason), { once: true })));
  const { result } = iniciar(); let tarea!: Promise<void>;
  act(() => { tarea = result.current.abrir(a); });
  await act(async () => { result.current.cerrar(); await tarea; });
  expect(result.current.foto).toBeNull(); expect(result.current.error).toBe("");
});
it("F06: dos consumidores no se cancelan entre sí", async () => {
  const primera = diferida<Photo>(); const segunda = diferida<Photo>();
  vi.mocked(getPhoto).mockReturnValueOnce(primera.promesa).mockReturnValueOnce(segunda.promesa);
  const uno = iniciar(); const dos = iniciar(); let tareaA!: Promise<void>; let tareaB!: Promise<void>;
  act(() => { tareaA = uno.result.current.abrir(a); tareaB = dos.result.current.abrir(b); });
  const signalB = vi.mocked(getPhoto).mock.calls[1]![1]!; act(() => uno.result.current.cerrar()); expect(signalB.aborted).toBe(false);
  await act(async () => { primera.resolver(a); segunda.resolver(b); await Promise.all([tareaA,tareaB]); });
  expect(uno.result.current.foto).toBeNull(); expect(dos.result.current.foto?.idFoto).toBe("b");
});
it("F06: StrictMode no cancela la lectura iniciada por una apertura posterior al montaje", async () => {
  vi.mocked(getPhoto).mockResolvedValue(a);
  function Marco({ children }: PropsWithChildren) { return <StrictMode>{children}</StrictMode>; }
  const { result } = renderHook(() => useDetalleFoto(a.albumId), { wrapper: Marco });
  expect(getPhoto).not.toHaveBeenCalled(); await act(async () => result.current.abrir(a)); expect(result.current.foto).toEqual(a);
});
