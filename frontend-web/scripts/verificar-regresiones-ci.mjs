import { readFileSync } from "node:fs";
import path from "node:path";

// Verifica el informe de la suite completa; no vuelve a ejecutar sus pruebas.
const normalizar = (ruta) => ruta.replaceAll("\\", "/");
try {
  const manifiesto = JSON.parse(readFileSync(new URL("./regresiones-ci.json", import.meta.url), "utf8"));
  const rutaInforme = path.resolve(process.argv[2] ?? ".vitest/web/resultados.json");
  const informe = JSON.parse(readFileSync(rutaInforme, "utf8"));
  if (!Array.isArray(manifiesto.suites) || manifiesto.suites.length === 0) throw new Error("El manifiesto no contiene suites requeridas.");
  if (!Array.isArray(informe.testResults)) throw new Error("El informe no contiene resultados de Vitest.");

  const errores = [];
  const declarados = new Set();
  let aprobados = 0;
  for (const requerida of manifiesto.suites) {
    if (typeof requerida.archivo !== "string" || !Array.isArray(requerida.casos) || requerida.casos.length === 0) {
      throw new Error("Suite requerida sin archivo o sin casos.");
    }
    const archivo = normalizar(requerida.archivo);
    const coincidentes = informe.testResults.filter((suite) => {
      const nombre = normalizar(String(suite.name ?? ""));
      return nombre === archivo || nombre.endsWith("/" + archivo);
    });
    const resultados = coincidentes.length === 1 ? coincidentes[0].assertionResults : [];
    for (const nombre of requerida.casos) {
      if (typeof nombre !== "string" || !nombre.trim()) throw new Error("Caso requerido sin nombre.");
      const clave = archivo + " :: " + nombre;
      if (declarados.has(clave)) throw new Error("Caso duplicado en el manifiesto: " + clave);
      declarados.add(clave);
      const encontrados = Array.isArray(resultados) ? resultados.filter((caso) => caso.fullName === nombre) : [];
      if (encontrados.length !== 1) errores.push(clave + ": ausente o ambiguo en el informe.");
      else if (encontrados[0].status !== "passed") errores.push(clave + ": estado " + encontrados[0].status + ".");
      else aprobados++;
    }
  }
  if (errores.length) throw new Error(errores.join("\n"));
  console.log(`Regresiones requeridas: ${aprobados}/${declarados.size} aprobadas en ${manifiesto.suites.length} archivos.`);
} catch (error) {
  console.error("No se verificaron las regresiones requeridas de CI:");
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
