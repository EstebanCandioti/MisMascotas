import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

beforeEach(() => {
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
