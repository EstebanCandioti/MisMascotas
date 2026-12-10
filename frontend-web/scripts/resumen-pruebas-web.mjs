import { appendFileSync, existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const carpeta = ".vitest/web";
mkdirSync(carpeta, { recursive: true });
const archivo = path.join(carpeta, "resultados.json");
const nombres = { "cuidado-compartido": "Cuidado compartido — WEB-CUI-01/02", permisos: "Permisos por mascota", autenticacion: "Autenticación", cuenta: "Cuenta — WEB-AUT-04", mascotas: "Mascotas", "eventos-clinicos": "Eventos clínicos", recordatorios: "Recordatorios", albumes: "Álbumes", fotos: "Fotos" };
const escapar = (valor) => String(valor).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const lineas = ["# Resultados del frontend web", "", `Backend de referencia: \`${process.env.BACKEND_REF ?? "consultar FRONTEND_BACKEND_DIR"}\`.`, "",
  "## Comprobaciones de código", "", "| Comprobación | Resultado |", "|---|---|"];
for (const [nombre, variable] of [["TypeScript (incluye null y ausencia)", "TYPECHECK_OUTCOME"], ["ESLint (elementos sin usar)", "LINT_OUTCOME"], ["Regresiones obligatorias de interfaz presentes y aprobadas", "REGRESIONES_OUTCOME"], ["Autenticación existente (node:test)", "AUTH_OUTCOME"], ["Build de producción", "BUILD_OUTCOME"]]) {
  lineas.push(`| ${nombre} | ${process.env[variable] ?? "Ver salida de la ejecución local"} |`);
}
if (existsSync(archivo)) {
  const informe = JSON.parse(readFileSync(archivo, "utf8"));
  lineas.push("", "## Pruebas por módulo", "", "| Módulo | Aprobadas | Fallidas | Omitidas |", "|---|---:|---:|---:|");
  const fallos = [];
  for (const [carpetaModulo, nombre] of Object.entries(nombres)) {
    const casos = informe.testResults.filter((f) => f.name.replaceAll("\\", "/").includes(`/tests/${carpetaModulo}/`)).flatMap((f) => f.assertionResults);
    const aprobadas = casos.filter((c) => c.status === "passed").length;
    const fallidas = casos.filter((c) => c.status === "failed").length;
    const omitidas = casos.length - aprobadas - fallidas;
    lineas.push(`| ${nombre} | ${aprobadas} | ${fallidas} | ${omitidas} |`);
    for (const caso of casos.filter((c) => c.status === "failed")) fallos.push({ nombre, caso });
  }
  lineas.push("", `**Total Vitest:** ${informe.numPassedTests} aprobadas, ${informe.numFailedTests} fallidas, ${informe.numPendingTests} omitidas.`, "",
    "Las ocho pruebas de respuestas incompatibles están pospuestas por decisión de alcance; no cuentan como aprobadas.",
    "También se posterga hasta después del MVP el alta pendiente tras deshabilitar usePets: el flujo actual desmonta el hook al salir y no utiliza esa transición. Las pruebas de aislamiento entre sesiones siguen activas.", "", "## Detalle de fallos", "");
  for (const { nombre, caso } of fallos) {
    const detalle = (caso.failureMessages ?? []).join("\n").replace(/\u001b\[[0-9;]*m/g, "");
    lineas.push(`<details><summary>${escapar(nombre + " — " + caso.fullName)}</summary>`, "", `<pre>${escapar(detalle.slice(0, 6000))}</pre>`, "", "</details>", "");
  }
  for (const suite of informe.testResults.filter((f) => f.status === "failed" && !f.assertionResults.some((c) => c.status === "failed"))) {
    lineas.push(`Fallo al cargar una suite: \`${path.basename(suite.name)}\``, "", `<pre>${escapar(suite.message ?? "Consultar el log de Vitest")}</pre>`, "");
  }
} else {
  lineas.push("", "No se generó resultados.json. Revisar instalación, arranque de Vitest y logs; no equivale a cero fallos.");
}
lineas.push("", "## Consultar el informe", "", "En esta ejecución, abrir **Artifacts → pruebas-frontend-web-…**. Descargar y abrir `index.html`; filtrar por módulo o por pruebas fallidas. Los archivos `resultados.json`, `junit.xml`, `auth-junit.xml` y los logs permiten ampliar el detalle.", "");
const markdown = lineas.join("\n");
writeFileSync(path.join(carpeta, "resumen.md"), markdown);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
console.log("Resumen escrito en .vitest/web/resumen.md");
