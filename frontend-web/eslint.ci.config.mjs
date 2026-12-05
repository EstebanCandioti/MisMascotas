import configuracionBase from "./eslint.config.mjs";

// Conserva parsers y plugins; limita la CI a elementos sin usar.
const configuracionSinReglas = configuracionBase.map((configuracion) => {
  // Un bloque solo de ignores debe conservarse como ignore global.
  if (!configuracion.rules) return configuracion;
  return {
    ...configuracion,
    rules: Object.fromEntries(
      Object.keys(configuracion.rules).map((regla) => [regla, "off"]),
    ),
  };
});

export default [
  ...configuracionSinReglas,
  {
    files: ["features/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "app/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}", "tests/**/*.{ts,tsx}", "vitest.*.ts"],
    // Las excepciones de imágenes pertenecen al lint global, no a la CI.
    linterOptions: { reportUnusedDisableDirectives: "off" },
    rules: {
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { args: "all", caughtErrors: "all", ignoreRestSiblings: false },
      ],
    },
  },
];
