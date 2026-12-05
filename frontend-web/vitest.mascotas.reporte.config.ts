import { defineConfig, mergeConfig } from "vitest/config";
import configuracionMascotas from "./vitest.mascotas.config";

// Se reutilizan exactamente las mismas pruebas; solo cambia su presentación.
export default mergeConfig(configuracionMascotas, defineConfig({
  test: {
    reporters: [
      "default",
      ["html", { outputDir: ".vitest/mascotas", singleFile: true }],
      "json",
    ],
    outputFile: { json: ".vitest/mascotas/resultados.json" },
  },
}));
