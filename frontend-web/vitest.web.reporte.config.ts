import { defineConfig, mergeConfig } from "vitest/config";
import configuracion from "./vitest.web.config";

export default mergeConfig(configuracion, defineConfig({ test: {
  reporters: ["default", ["html", { outputDir: ".vitest/web", singleFile: true }], "json", "junit"],
  outputFile: { json: ".vitest/web/resultados.json", junit: ".vitest/web/junit.xml" },
} }));
