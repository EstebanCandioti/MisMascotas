import configuracionBase from "./eslint.config.mjs";

// Conserva parsers y plugins; limita este piloto a elementos sin usar.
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
    files: [
      "features/pets/**/*.{ts,tsx}",
      "tests/mascotas/**/*.{ts,tsx}",
      "vitest.mascotas.config.ts",
      "vitest.mascotas.reporte.config.ts",
      "components/screens/pets-view.tsx",
      "components/screens/pet-detail-view.tsx",
      "app/(authenticated)/mascotas/**/*.tsx",
    ],
    // Las excepciones de imágenes pertenecen al lint global, no a este piloto.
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
