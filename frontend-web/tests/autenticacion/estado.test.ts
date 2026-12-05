import { expect, it } from "vitest";
import { actualizarEstadoDeCodigo } from "@/features/auth/code-state";
import { clearPreAuth, clearSession, readPreAuth, readSession, savePreAuth, saveSession } from "@/lib/auth/session-storage";
const pre = { token: "token", tipo: "Bearer", mensaje: "Código enviado" };
it("espera cero habilita el reenvío ahora y conserva cero intentos", () => {
  expect(actualizarEstadoDeCodigo(pre, { intentosRestantes: 0, reenvioDisponibleEnSegundos: 0 })).toEqual({ ...pre, intentosRestantes: 0, reenvioDisponibleEn: Date.now() });
});
it("convierte segundos a milisegundos sin modificar las credenciales", () => {
  const copia = { ...pre };
  const resultado = actualizarEstadoDeCodigo(pre, { intentosRestantes: 3, reenvioDisponibleEnSegundos: 61 });
  expect(resultado).toEqual({ ...pre, intentosRestantes: 3, reenvioDisponibleEn: Date.now() + 61000 });
  expect(pre).toEqual(copia);
});
it("recargar el almacenamiento no reinicia el plazo del código", () => {
  const estado = actualizarEstadoDeCodigo(pre, { intentosRestantes: 1, reenvioDisponibleEnSegundos: 60 });
  savePreAuth(estado);
  expect(readPreAuth()).toEqual(estado);
  expect(readPreAuth()?.reenvioDisponibleEn).toBe(estado.reenvioDisponibleEn);
});
it("recupera una preautenticación anterior sin metadatos opcionales", () => {
  savePreAuth(pre);
  expect(readPreAuth()).toEqual(pre);
});
it("eliminar preautenticación no elimina una sesión autenticada", () => {
  const sesion = { accessToken: "acceso", refreshToken: "renovacion", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" };
  saveSession(sesion); savePreAuth(pre); clearPreAuth();
  expect(readPreAuth()).toBeNull(); expect(readSession()).toEqual(sesion);
  clearSession(); expect(readSession()).toBeNull();
});
