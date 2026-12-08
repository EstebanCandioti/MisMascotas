import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { AuthScreen } from "@/components/auth/auth-screen";
import { diferida } from "../mascotas/datos";
const contexto = vi.hoisted(() => ({
  status: "anonymous" as "anonymous" | "awaiting-code",
  notice: "", tipoAviso: "error", preAuthMessage: "Código enviado",
  reenvioDisponibleEn: null as number | null, intentosRestantes: 5,
  reenviarCodigo: vi.fn(async () => {}), login: vi.fn(async () => {}), register: vi.fn(async () => {}), verifyCode: vi.fn(async () => {}), cancelVerification: vi.fn(),
}));
vi.mock("@/features/auth/auth-context", () => ({ useAuth: () => contexto }));
beforeEach(() => {
  contexto.status = "anonymous"; contexto.reenvioDisponibleEn = null; contexto.intentosRestantes = 5;
  for (const accion of [contexto.login, contexto.register, contexto.verifyCode, contexto.reenviarCodigo]) accion.mockReset().mockResolvedValue();
});
function cambiar(nombre: RegExp, valor: string) { fireEvent.change(screen.getByLabelText(nombre), { target: { value: valor } }); }
function credenciales() { cambiar(/^Correo electrónico/, "qa@prueba.local"); cambiar(/^Contraseña/, "ClaveQa123!"); }
const enviar = (boton: string) => fireEvent.submit(screen.getByRole("button", { name: boton }).closest("form")!);
function codigo(valor: string) { cambiar(/^Código de verificación/, valor); }
function verificar() { contexto.status = "awaiting-code"; render(<AuthScreen />); }

it.each([["", "ClaveQa123!"], ["sin-correo", "ClaveQa123!"], ["qa@prueba.local", ""]])("submit login: credenciales inválidas %j no se envían", (email, password) => {
  render(<AuthScreen />); cambiar(/^Correo electrónico/, email); cambiar(/^Contraseña/, password); enviar("Ingresar");
  expect(contexto.login).not.toHaveBeenCalled(); expect(contexto.register).not.toHaveBeenCalled();
});
it("login: las credenciales válidas conservan su contenido", async () => {
  render(<AuthScreen />); credenciales(); await userEvent.setup().click(screen.getByRole("button", { name: "Ingresar" }));
  expect(contexto.login).toHaveBeenCalledExactlyOnceWith({ email: "qa@prueba.local", password: "ClaveQa123!" });
});
it("registro: contraseñas distintas no se envían", async () => {
  render(<AuthScreen />); await userEvent.setup().click(screen.getByRole("button", { name: "Registrate gratis" }));
  cambiar(/^Nombre/, "QA"); credenciales(); cambiar(/^Repetir contraseña/, "OtraClave123!"); enviar("Crear cuenta");
  expect(contexto.register).not.toHaveBeenCalled(); expect(screen.getByRole("alert").textContent).toContain("no coinciden");
});
it("registro: datos válidos envían nombre completo sin cambiar la contraseña", async () => {
  render(<AuthScreen />); await userEvent.setup().click(screen.getByRole("button", { name: "Registrate gratis" }));
  cambiar(/^Nombre/, "  QA  "); cambiar(/^Apellido/, "  Prueba  "); credenciales(); cambiar(/^Repetir contraseña/, "ClaveQa123!"); enviar("Crear cuenta");
  expect(contexto.register).toHaveBeenCalledExactlyOnceWith({ nombre: "QA Prueba", email: "qa@prueba.local", password: "ClaveQa123!" });
});
it.each(["", "12345", "12A456", "1234567"])("submit 2FA: código inválido %j no consume un intento", (valor) => {
  verificar(); codigo(valor); enviar("Verificar código"); expect(contexto.verifyCode).not.toHaveBeenCalled();
});
it("2FA: conserva los ceros iniciales al verificar", async () => {
  verificar(); codigo("012345"); await userEvent.setup().click(screen.getByRole("button", { name: "Verificar código" }));
  expect(contexto.verifyCode).toHaveBeenCalledExactlyOnceWith("012345");
});
it("2FA: durante la espera bloquea reenvío pero permite verificar el código vigente", async () => {
  contexto.reenvioDisponibleEn = Date.now() + 60000; verificar();
  const reenviar = screen.getByRole("button", { name: "Pedir otro código" }) as HTMLButtonElement;
  expect(reenviar.disabled).toBe(true); fireEvent.click(reenviar); expect(contexto.reenviarCodigo).not.toHaveBeenCalled();
  codigo("012345"); await userEvent.setup().click(screen.getByRole("button", { name: "Verificar código" })); expect(contexto.verifyCode).toHaveBeenCalledOnce();
});
it("2FA: al terminar la espera se habilita el reenvío sin recargar", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  contexto.reenvioDisponibleEn = Date.now() + 1000; verificar();
  const boton = screen.getByRole("button", { name: "Pedir otro código" }) as HTMLButtonElement;
  expect(boton.disabled).toBe(true); await act(async () => { vi.advanceTimersByTime(1100); });
  expect(boton.disabled).toBe(false); fireEvent.click(boton); expect(contexto.reenviarCodigo).toHaveBeenCalledOnce();
});
it("2FA: con cero intentos no verifica ni siquiera con submit directo", () => {
  contexto.intentosRestantes = 0; verificar(); codigo("012345"); enviar("Verificar código"); expect(contexto.verifyCode).not.toHaveBeenCalled();
});
it("login: dos envíos simultáneos comparten un único intento", async () => {
  const pendiente = diferida<void>(); contexto.login.mockReturnValue(pendiente.promesa); render(<AuthScreen />); credenciales();
  const form = screen.getByRole("button", { name: "Ingresar" }).closest("form")!;
  fireEvent.submit(form); fireEvent.submit(form); expect(contexto.login).toHaveBeenCalledOnce(); await act(async () => pendiente.resolver());
});
it("2FA: dos envíos simultáneos no consumen dos intentos", async () => {
  const pendiente = diferida<void>(); contexto.verifyCode.mockReturnValue(pendiente.promesa); verificar(); codigo("012345");
  const form = screen.getByRole("button", { name: "Verificar código" }).closest("form")!;
  fireEvent.submit(form); fireEvent.submit(form); expect(contexto.verifyCode).toHaveBeenCalledOnce(); await act(async () => pendiente.resolver());
});
it("login: un rechazo muestra el error y permite reintentar sin perder el correo", async () => {
  contexto.login.mockRejectedValueOnce(new Error("Credenciales inválidas")); render(<AuthScreen />); credenciales();
  await userEvent.setup().click(screen.getByRole("button", { name: "Ingresar" }));
  expect(screen.getByRole("alert").textContent).toContain("Credenciales inválidas"); expect((screen.getByLabelText(/^Correo electrónico/) as HTMLInputElement).value).toBe("qa@prueba.local");
  await userEvent.setup().click(screen.getByRole("button", { name: "Ingresar" })); expect(contexto.login).toHaveBeenCalledTimes(2);
});

it("login: el botón Ingresar no envía un correo mal formado", async () => {
  render(<AuthScreen />); credenciales(); cambiar(/^Correo electrónico/, "sin-correo");
  await userEvent.setup().click(screen.getByRole("button", { name: "Ingresar" })); expect(contexto.login).not.toHaveBeenCalled();
});
it.each(["12345", "12A456"])("2FA: Verificar código no envía el valor inválido %j", async (valor) => {
  verificar(); codigo(valor); await userEvent.setup().click(screen.getByRole("button", { name: "Verificar código" })); expect(contexto.verifyCode).not.toHaveBeenCalled();
});
it("registro: submit directo sin nombre no se envía aunque las contraseñas coincidan", async () => {
  render(<AuthScreen />); await userEvent.setup().click(screen.getByRole("button", { name: "Registrate gratis" }));
  credenciales(); cambiar(/^Repetir contraseña/, "ClaveQa123!"); enviar("Crear cuenta"); expect(contexto.register).not.toHaveBeenCalled();
});
