import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const raiz = fileURLToPath(new URL("../", import.meta.url));

// Ejecuta los módulos reales sin servidor ni dependencias nuevas de pruebas.
// Las sustituciones permiten controlar HTTP y el contexto al renderizar la pantalla.
function crearCargador(sustituciones = {}) {
  const cache = new Map();
  function cargar(nombre) {
    if (Object.hasOwn(sustituciones, nombre)) return sustituciones[nombre];
    if (!nombre.startsWith("@/")) return require(nombre);
    const base = path.join(raiz, nombre.slice(2));
    const archivo = [base + ".ts", base + ".tsx"].find((candidato) => {
      try { readFileSync(candidato); return true; } catch { return false; }
    });
    if (!archivo) throw new Error("Módulo no encontrado: " + nombre);
    if (cache.has(archivo)) return cache.get(archivo).exports;
    const modulo = { exports: {} };
    cache.set(archivo, modulo);
    const { outputText } = ts.transpileModule(readFileSync(archivo, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    });
    new Function("require", "module", "exports", outputText)(cargar, modulo, modulo.exports);
    return modulo.exports;
  }
  return cargar;
}

function clienteDePrueba() {
  const cargar = crearCargador({ "@/lib/config/api-config": { API_URL: "https://api.prueba" } });
  return {
    api: cargar("@/features/auth/api"),
    cliente: cargar("@/lib/api/api-client"),
    ApiError: cargar("@/lib/api/api-error").ApiError,
  };
}

function respuestaDeEspera(valor) {
  return new Response(JSON.stringify({
    codigo: "ESPERA_CODIGO_VERIFICACION",
    mensaje: "Esperá antes de pedir otro código",
    timestamp: "2026-12-04T19:00:00Z",
  }), {
    status: 429,
    headers: valor === null ? {} : { "Retry-After": valor },
  });
}

test("El reenvío usa POST y el Bearer de preautenticación, sin contraseña ni cuerpo", async (t) => {
  const { api } = clienteDePrueba();
  t.mock.method(globalThis, "fetch", async (url, opciones) => {
    assert.equal(url, "https://api.prueba/auth/reenviar-codigo");
    assert.equal(opciones.method, "POST");
    assert.equal(opciones.headers.get("Authorization"), "Bearer preautenticacion");
    assert.equal(opciones.body, undefined);
    return Response.json({ token: "nuevo", tipo: "Bearer", mensaje: "Correo solicitado", reenvioDisponibleEnSegundos: 60, intentosRestantes: 5 });
  });
  assert.equal((await api.reenviarCodigo("preautenticacion")).token, "nuevo");
});

for (const [encabezado, esperado] of [["73", 73], ["0", 0], [null, undefined], ["inválido", undefined], ["-5", undefined], ["1.5", undefined]]) {
  test(`Retry-After ${encabezado}: conserva segundos válidos sin inventar esperas`, async (t) => {
    const { api, ApiError } = clienteDePrueba();
    t.mock.method(globalThis, "fetch", async () => respuestaDeEspera(encabezado));
    await assert.rejects(api.reenviarCodigo("preautenticacion"), (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, 429);
      assert.equal(error.code, "ESPERA_CODIGO_VERIFICACION");
      assert.equal(error.retryAfterSeconds, esperado);
      return true;
    });
  });
}

test("Un 401 de reenvío no intenta refresh ni repite la solicitud", async (t) => {
  const { api, cliente } = clienteDePrueba();
  let solicitudes = 0;
  const desconectar = cliente.configureApiAuth({
    getSession: () => { throw new Error("No debe consultar la sesión autenticada"); },
    refreshSession: () => { throw new Error("No debe renovar"); },
    onSessionExpired: () => { throw new Error("No debe expirar una sesión de acceso"); },
  });
  t.after(desconectar);
  t.mock.method(globalThis, "fetch", async () => {
    solicitudes++;
    return Response.json({ codigo: "NO_AUTENTICADO", mensaje: "Token inválido", timestamp: "hoy" }, { status: 401 });
  });
  await assert.rejects(api.reenviarCodigo("preautenticacion"), (error) => error.status === 401);
  assert.equal(solicitudes, 1);
});

test("La verificación manda el código como texto y conserva ceros iniciales", async (t) => {
  const { api } = clienteDePrueba();
  t.mock.method(globalThis, "fetch", async (url, opciones) => {
    assert.equal(url, "https://api.prueba/auth/verificar-codigo");
    assert.equal(opciones.body, '{"codigo":"001234"}');
    assert.equal(opciones.headers.get("Authorization"), "Bearer nuevo");
    return Response.json({ accessToken: "acceso", refreshToken: "refresh", tipo: "Bearer", accessTokenExpiraEn: "fecha" });
  });
  assert.equal((await api.verifyCode({ codigo: "001234" }, "nuevo")).accessToken, "acceso");
});

for (const [estado, codigo] of [[400, "CODIGO_INVALIDO"], [410, "CODIGO_EXPIRADO"], [500, "ERROR_INTERNO"]]) {
  test(`La verificación conserva ${estado}/${codigo} y no lo convierte en una sesión válida`, async (t) => {
    const { api } = clienteDePrueba();
    t.mock.method(globalThis, "fetch", async () => Response.json({ codigo, mensaje: "Código rechazado", timestamp: "hoy" }, { status: estado }));
    await assert.rejects(api.verifyCode({ codigo: "123456" }, "preautenticacion"), (error) => error.status === estado && error.code === codigo);
  });
}

function renderizarPantalla(reenvioDisponibleEn, intentosRestantes = 5) {
  const cargar = crearCargador({
    "@/features/auth/auth-context": {
      useAuth: () => ({ status: "awaiting-code", preAuthMessage: "Revisá tu correo", reenvioDisponibleEn, intentosRestantes }),
    },
  });
  const { AuthScreen } = cargar("@/components/auth/auth-screen");
  return renderToStaticMarkup(React.createElement(AuthScreen));
}

test("La espera muestra el plazo recibido y bloquea solo el reenvío", (t) => {
  t.mock.method(Date, "now", () => 1_000_000);
  const html = renderizarPantalla(1_073_000);
  assert.match(html, /Podés pedir otro código en 1:13/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Pedir otro código/);
  const verificar = html.match(/<button[^>]*type="submit"[^>]*>/)[0];
  assert.doesNotMatch(verificar, /disabled/);
});

test("Al terminar el plazo se puede reenviar sin emitir automáticamente otro código", (t) => {
  t.mock.method(Date, "now", () => 1_074_000);
  const html = renderizarPantalla(1_073_000);
  assert.doesNotMatch(html, /Podés pedir otro código en/);
  assert.match(html, /<button class="auth-back auth-resend" type="button">Pedir otro código/);
});

test("La preautenticación conserva la espera al recargar y nunca guarda una contraseña", (t) => {
  const datos = new Map();
  const ventanaAnterior = Object.getOwnPropertyDescriptor(globalThis, "window");
  t.after(() => {
    if (ventanaAnterior) Object.defineProperty(globalThis, "window", ventanaAnterior);
    else delete globalThis.window;
  });
  Object.defineProperty(globalThis, "window", { configurable: true, value: { sessionStorage: {
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => datos.set(clave, valor),
    removeItem: (clave) => datos.delete(clave),
  } } });
  const almacenamiento = crearCargador()("@/lib/auth/session-storage");
  almacenamiento.savePreAuth({ token: "nuevo", tipo: "Bearer", mensaje: "Correo solicitado", reenvioDisponibleEn: 1_073_000 });
  assert.equal(almacenamiento.readPreAuth().reenvioDisponibleEn, 1_073_000);
  assert.equal(almacenamiento.readSession(), null);
  assert.equal(Object.hasOwn(almacenamiento.readPreAuth(), "password"), false);
});


function prepararAlmacenamiento(t) {
  const datos = new Map();
  const descriptorAnterior = Object.getOwnPropertyDescriptor(globalThis, "window");
  t.after(() => {
    if (descriptorAnterior) Object.defineProperty(globalThis, "window", descriptorAnterior);
    else delete globalThis.window;
  });
  Object.defineProperty(globalThis, "window", { configurable: true, value: { sessionStorage: {
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => datos.set(clave, valor),
    removeItem: (clave) => datos.delete(clave),
  } } });
  return datos;
}

for (const operacion of ["login", "register"]) {
  test(`${operacion}: la respuesta exitosa inicia la espera sin necesitar un 429`, async (t) => {
    prepararAlmacenamiento(t);
    t.mock.method(Date, "now", () => 1_000_000);
    const cargar = crearCargador({ "@/lib/config/api-config": { API_URL: "https://api.prueba" } });
    const { AuthProvider, useAuth } = cargar("@/features/auth/auth-context");
    let autenticacion;
    function CapturarAutenticacion() {
      autenticacion = useAuth();
      return null;
    }
    // Captura las acciones públicas del provider real; HTTP y almacenamiento están controlados.
    renderToStaticMarkup(React.createElement(AuthProvider, null, React.createElement(CapturarAutenticacion)));
    t.mock.method(globalThis, "fetch", async (url) => {
      assert.equal(url, `https://api.prueba/auth/${operacion}`);
      return Response.json({ token: "preautenticacion", tipo: "Bearer", mensaje: "Código enviado", reenvioDisponibleEnSegundos: 60, intentosRestantes: 5 });
    });
    await autenticacion[operacion]({ email: "qa@prueba.local", password: "solo-en-memoria", nombre: "QA" });
    const almacenamiento = cargar("@/lib/auth/session-storage");
    const pendiente = almacenamiento.readPreAuth();
    assert.equal(pendiente.reenvioDisponibleEn, 1_060_000);
    assert.equal(pendiente.intentosRestantes, 5);
    assert.equal(Object.hasOwn(pendiente, "password"), false);
    assert.equal(almacenamiento.readSession(), null);
  });
}

test("Estado del código: GET con preautenticación y datos actuales del servidor", async (t) => {
  const { api, cliente } = clienteDePrueba();
  const desconectar = cliente.configureApiAuth({
    getSession: () => { throw new Error("No debe usar access token"); },
    refreshSession: () => { throw new Error("No debe renovar"); },
    onSessionExpired: () => { throw new Error("No debe expirar la sesión de acceso"); },
  });
  t.after(desconectar);
  t.mock.method(globalThis, "fetch", async (url, opciones) => {
    assert.equal(url, "https://api.prueba/auth/estado-codigo");
    assert.equal(opciones.method, "GET");
    assert.equal(opciones.headers.get("Authorization"), "Bearer pendiente");
    return Response.json({ intentosRestantes: 3, reenvioDisponibleEnSegundos: 42 });
  });
  const estado = await api.obtenerEstadoCodigo("pendiente");
  assert.equal(estado.intentosRestantes, 3);
  assert.equal(estado.reenvioDisponibleEnSegundos, 42);
});

test("La sincronización reemplaza intentos y espera antiguos, incluso con cero intentos", (t) => {
  t.mock.method(Date, "now", () => 1_000_000);
  const { actualizarEstadoDeCodigo } = crearCargador()("@/features/auth/code-state");
  const anterior = { token: "pendiente", tipo: "Bearer", mensaje: "Código enviado", intentosRestantes: 5, reenvioDisponibleEn: 1_060_000 };
  const actualizado = actualizarEstadoDeCodigo(anterior, { intentosRestantes: 3, reenvioDisponibleEnSegundos: 42 });
  assert.equal(actualizado.intentosRestantes, 3);
  assert.equal(actualizado.reenvioDisponibleEn, 1_042_000);
  assert.equal(actualizarEstadoDeCodigo(actualizado, { intentosRestantes: 0, reenvioDisponibleEnSegundos: 0 }).intentosRestantes, 0);
});

test("La pantalla muestra los intentos que confirmó el servidor", (t) => {
  t.mock.method(Date, "now", () => 1_000_000);
  assert.match(renderizarPantalla(1_042_000, 3), /Podés intentar este código <strong>3<\/strong> veces más antes de que se anule\./);
});

test("Un código agotado bloquea la verificación y permite reenviar al terminar la espera", (t) => {
  t.mock.method(Date, "now", () => 1_074_000);
  const html = renderizarPantalla(1_073_000, 0);
  assert.match(html, /Este código agotó sus intentos/);
  assert.match(html, /<button[^>]*type="submit"[^>]*disabled=""/);
  assert.match(html, /<button class="auth-back auth-resend" type="button">Pedir otro código/);
});


for (const intentosRestantes of [3, 0]) {
  test(`El error de código conserva ${intentosRestantes} intentos informados por el backend`, async (t) => {
    const { api, ApiError } = clienteDePrueba();
    t.mock.method(globalThis, "fetch", async () => Response.json({
      codigo: "CODIGO_INVALIDO", mensaje: "Código rechazado", timestamp: "hoy", intentosRestantes,
    }, { status: 400 }));
    await assert.rejects(api.verifyCode({ codigo: "123456" }, "preautenticacion"), (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, "CODIGO_INVALIDO");
      assert.equal(error.intentosRestantes, intentosRestantes);
      return true;
    });
  });
}

for (const intentosRestantes of [-1, 1.5, "3", null]) {
  test(`Un presupuesto inválido (${intentosRestantes}) no se propaga como cantidad de intentos`, async (t) => {
    const { api } = clienteDePrueba();
    t.mock.method(globalThis, "fetch", async () => Response.json({
      codigo: "CODIGO_INVALIDO", mensaje: "Código rechazado", timestamp: "hoy", intentosRestantes,
    }, { status: 400 }));
    await assert.rejects(api.verifyCode({ codigo: "123456" }, "preautenticacion"), (error) => {
      assert.equal(error.status, 400);
      assert.equal(error.intentosRestantes, undefined);
      return true;
    });
  });
}
