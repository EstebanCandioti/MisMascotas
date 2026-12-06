import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DesactivarCuentaDialog } from "@/features/account/desactivar-cuenta-dialog";
import { useDesactivarCuenta } from "@/features/account/use-desactivar-cuenta";
import { renderHook } from "@testing-library/react";
import { desactivarCuenta } from "@/features/account/api";
import { ApiError } from "@/lib/api/api-error";
import { prepararDialogoNativo } from "./preparacion-dialogo";

const { finalizar } = vi.hoisted(() => ({ finalizar: vi.fn() }));
vi.mock("@/features/account/api", () => ({ desactivarCuenta: vi.fn() }));
vi.mock("@/features/auth/auth-context", () => ({ useAuth: () => ({ finalizarSesionPorDesactivacion: finalizar }) }));

prepararDialogoNativo();
beforeEach(() => {
  vi.mocked(desactivarCuenta).mockReset().mockResolvedValue(undefined);
  finalizar.mockReset();
});

function diferida() {
  let resolver!: () => void;
  let rechazar!: (error: unknown) => void;
  const promesa = new Promise<void>((resolve, reject) => { resolver = resolve; rechazar = reject; });
  return { promesa, resolver, rechazar };
}

describe("Confirmación de desactivación", () => {
  it("exige exactamente desactivar y se deshabilita al borrar una letra", async () => {
    const usuario = userEvent.setup();
    render(<DesactivarCuentaDialog onClose={vi.fn()} />);
    const entrada = screen.getByRole("textbox");
    const boton = screen.getByRole("button", { name: "Desactivar cuenta" }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    for (const textoInvalido of ["Desactivar", " desactivar", "desactivar ", "desactiva", " "]) {
      await usuario.clear(entrada);
      await usuario.type(entrada, textoInvalido);
      expect(boton.disabled).toBe(true);
    }
    await usuario.clear(entrada);
    await usuario.type(entrada, "desactivar");
    expect(boton.disabled).toBe(false);
    await usuario.keyboard("{Backspace}");
    expect(boton.disabled).toBe(true);
    expect(desactivarCuenta).not.toHaveBeenCalled();
  });

  it("cancelar no envía la operación y restaura el desplazamiento al desmontar", async () => {
    const usuario = userEvent.setup();
    const cerrar = vi.fn();
    const previo = document.body.style.overflow;
    const { unmount } = render(<DesactivarCuentaDialog onClose={cerrar} />);
    expect(document.body.style.overflow).toBe("hidden");
    await usuario.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(cerrar).toHaveBeenCalledOnce();
    expect(desactivarCuenta).not.toHaveBeenCalled();
    unmount();
    expect(document.body.style.overflow).toBe(previo);
  });

  it("durante el envío bloquea controles, Escape y nuevos envíos; un 409 habilita reintentar", async () => {
    const usuario = userEvent.setup();
    const pendiente = diferida();
    vi.mocked(desactivarCuenta).mockReturnValueOnce(pendiente.promesa);
    const cerrar = vi.fn();
    render(<DesactivarCuentaDialog onClose={cerrar} />);
    await usuario.type(screen.getByRole("textbox"), "desactivar");
    await usuario.click(screen.getByRole("button", { name: "Desactivar cuenta" }));
    const dialogo = screen.getByRole("dialog");
    expect(dialogo.getAttribute("aria-busy")).toBe("true");
    expect((screen.getByRole("textbox") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Cancelar" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toContain("Desactivando cuenta");
    const escape = new Event("cancel", { cancelable: true });
    fireEvent(dialogo, escape);
    expect(escape.defaultPrevented).toBe(true);
    expect(cerrar).not.toHaveBeenCalled();
    fireEvent.submit(dialogo.querySelector("form")!);
    expect(desactivarCuenta).toHaveBeenCalledOnce();
    await act(async () => pendiente.rechazar(new ApiError("No confirmada", { kind: "backend", status: 409, code: "DESACTIVACION_NO_CONFIRMADA" })));
    expect(screen.getByRole("alert").textContent).toContain("Tu cuenta sigue activa");
    expect((screen.getByRole("button", { name: "Desactivar cuenta" }) as HTMLButtonElement).disabled).toBe(false);
    expect(finalizar).not.toHaveBeenCalled();
    await usuario.click(screen.getByRole("button", { name: "Desactivar cuenta" }));
    await waitFor(() => expect(finalizar).toHaveBeenCalledOnce());
    expect(desactivarCuenta).toHaveBeenCalledTimes(2);
  });
});

it("el hook comparte el envío y limpia la sesión únicamente después del éxito", async () => {
  const pendiente = diferida();
  vi.mocked(desactivarCuenta).mockReturnValueOnce(pendiente.promesa);
  const { result } = renderHook(() => useDesactivarCuenta());
  let envio!: Promise<void>;
  act(() => {
    envio = result.current.confirmarDesactivacion();
    void result.current.confirmarDesactivacion();
  });
  expect(desactivarCuenta).toHaveBeenCalledOnce();
  expect(finalizar).not.toHaveBeenCalled();
  expect(result.current.enviando).toBe(true);
  await act(async () => { pendiente.resolver(); await envio; });
  expect(finalizar).toHaveBeenCalledOnce();
});

it.each([
  [new ApiError("Sin red", { kind: "network" }), "No pudimos confirmar si la cuenta se desactivó"],
  [new ApiError("Fallo", { kind: "backend", status: 500 }), "No se pudo completar la desactivación"],
  [new ApiError("Sin sesión", { kind: "session-expired", status: 401 }), "Iniciá sesión nuevamente"],
])("un error no limpia la sesión ni anuncia éxito", async (error, mensaje) => {
  vi.mocked(desactivarCuenta).mockRejectedValueOnce(error);
  const { result } = renderHook(() => useDesactivarCuenta());
  await act(async () => result.current.confirmarDesactivacion());
  expect(result.current.enviando).toBe(false);
  expect(result.current.error).toContain(mensaje);
  expect(finalizar).not.toHaveBeenCalled();
});


it("la confirmación explica sesiones, datos y renovaciones sin prometer un reembolso", () => {
  render(<DesactivarCuentaDialog onClose={vi.fn()} />);
  const texto = screen.getByRole("dialog").textContent;
  expect(texto).toContain("Se cerrarán todas tus sesiones");
  expect(texto).toContain("se cancelarán las renovaciones automáticas");
  expect(texto).toContain("Tus datos, mascotas, historial y pagos se conservarán");
  expect(texto).toContain("Los períodos ya abonados no se eliminan");
  expect(texto).toContain("no genera reembolsos");
  expect(texto).toContain("No podrás volver a ingresar mientras tu cuenta esté desactivada");
});

it("Escape permite cancelar antes del envío y el clic fuera no confirma ni cierra", () => {
  const cerrar = vi.fn();
  render(<DesactivarCuentaDialog onClose={cerrar} />);
  const dialogo = screen.getByRole("dialog");
  fireEvent.click(dialogo);
  expect(cerrar).not.toHaveBeenCalled();
  expect(desactivarCuenta).not.toHaveBeenCalled();
  fireEvent(dialogo, new Event("cancel", { cancelable: true }));
  expect(cerrar).toHaveBeenCalledOnce();
  expect(desactivarCuenta).not.toHaveBeenCalled();
});
