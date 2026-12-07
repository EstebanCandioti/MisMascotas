import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

/** jsdom no implementa CSS.escape, requerido por user-event para navegar radios con teclado. */
function escaparCss(valor: string): string {
  return Array.from(String(valor)).map((caracter, indice, todos) => {
    const codigo = caracter.charCodeAt(0);
    if (codigo === 0) return "\uFFFD";
    if ((codigo >= 1 && codigo <= 31) || codigo === 127 || (indice === 0 && /[0-9]/.test(caracter))
      || (indice === 1 && todos[0] === "-" && /[0-9]/.test(caracter))) return "\\" + codigo.toString(16) + " ";
    if (indice === 0 && caracter === "-" && todos.length === 1) return "\\-";
    return codigo >= 128 || /[a-zA-Z0-9_-]/.test(caracter) ? caracter : "\\" + caracter;
  }).join("");
}

beforeEach(() => {
  if (!globalThis.CSS?.escape) vi.stubGlobal("CSS", { ...globalThis.CSS, escape: escaparCss });
  // Se fija únicamente Date; las esperas de React y user-event siguen siendo reales.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T15:00:00-03:00"));
  vi.stubGlobal("fetch", vi.fn(() => {
    throw new Error("La prueba intentó HTTP sin simularlo");
  }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});
