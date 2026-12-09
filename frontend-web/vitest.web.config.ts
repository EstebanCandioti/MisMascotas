import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

process.env.TZ = "America/Argentina/Buenos_Aires";
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    name: "Frontend web", environment: "jsdom",
    include: ["tests/{mascotas,autenticacion,cuenta,cuidado-compartido,permisos,eventos-clinicos,recordatorios,albumes,fotos}/**/*.test.{ts,tsx}"],
    setupFiles: ["tests/mascotas/preparacion.ts"], maxWorkers: 2,
    restoreMocks: true, clearMocks: true, unstubGlobals: true, testTimeout: 5000,
  },
});
