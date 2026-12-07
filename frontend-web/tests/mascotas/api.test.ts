import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureApiAuth } from "@/lib/api/api-client";
import { ApiError } from "@/lib/api/api-error";
import { createPet, deletePet, getPet, listPets, updatePet } from "@/features/pets/api";
import type { CambioImagen } from "@/features/pets/types";
import { ID_MASCOTA, ID_OTRA, mascota, solicitud } from "./datos";

vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.mascotas.test" }));
const sesion = { accessToken: "acceso-ficticio", refreshToken: "refresh-ficticio", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" };
let desconectar: () => void;
beforeEach(() => {
  desconectar = configureApiAuth({ getSession: () => sesion, refreshSession: vi.fn(async () => sesion), onSessionExpired: vi.fn() });
});
afterEach(() => desconectar());

function responder(datos: unknown, status = 200) {
  const fetchSimulado = vi.fn<typeof fetch>(async () => Response.json(datos, { status }));
  vi.stubGlobal("fetch", fetchSimulado);
  return fetchSimulado;
}

describe("HTTP real del módulo con respuestas controladas", () => {
  it("GET listado conserva homónimos por ID, sin combinar sus datos", async () => {
    const datos = [mascota(), mascota({ idMascota: ID_OTRA, pesoActual: 0.08 })];
    const fetchSimulado = responder(datos);
    expect(await listPets()).toEqual(datos);
    expect(fetchSimulado.mock.calls[0]![0]).toBe("https://api.mascotas.test/mascotas");
  });

  it("GET detalle conserva cada valor, decimales, cero, Unicode y fechas", async () => {
    const datos = mascota({ nombre: "Ámbar ¿🐾?", raza: "Mestizo", pesoActual: 0.08, notas: "Línea 1\nLínea 2", edadValor: 0, edadUnidad: "dias", fechaAproximada: true });
    const fetchSimulado = responder(datos);
    expect(await getPet(ID_MASCOTA)).toEqual(datos);
    const [ruta, opciones] = fetchSimulado.mock.calls[0]!;
    expect(ruta).toBe("https://api.mascotas.test/mascotas/" + ID_MASCOTA);
    expect(new Headers(opciones?.headers).get("Authorization")).toBe("Bearer acceso-ficticio");
  });

  it("GET detalle transmite la señal de cancelación hasta fetch", async () => {
    const consulta = new AbortController();
    const enviar = responder(mascota());
    await getPet(ID_MASCOTA, consulta.signal);
    expect(enviar.mock.calls[0]![1]?.signal).toBe(consulta.signal);
  });

  it("GET detalle cancelado antes de empezar no envía solicitudes", async () => {
    const consulta = new AbortController();
    consulta.abort();
    const enviar = responder(mascota());
    await expect(getPet(ID_MASCOTA, consulta.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(enviar).not.toHaveBeenCalled();
  });

  it("conserva null donde el contrato lo admite sin inventar valores", async () => {
    const datos = mascota();
    responder(datos);
    expect(await getPet(ID_MASCOTA)).toEqual(datos);
  });

  it("GET lista vacía devuelve []", async () => {
    responder([]);
    expect(await listPets()).toEqual([]);
  });

  it.each([["alta", "POST"], ["edición", "PUT"]] as const)("%s envía exactamente los datos JSON esperados con %s", async (operacion, metodo) => {
    const datos = solicitud({ nombre: "Ñandú", especie: "Ave", pesoActual: 0.01, edadValor: 0, edadUnidad: "dias", fechaAproximada: true });
    const resultado = mascota({ ...datos });
    const fetchSimulado = responder(resultado, operacion === "alta" ? 201 : 200);
    const obtenido = operacion === "alta" ? await createPet(datos) : await updatePet(ID_MASCOTA, datos);
    expect(obtenido).toEqual(resultado);
    const [ruta, opciones] = fetchSimulado.mock.calls[0]!;
    expect(ruta).toBe("https://api.mascotas.test/mascotas" + (operacion === "alta" ? "" : "/" + ID_MASCOTA));
    expect(opciones?.method).toBe(metodo);
    expect(JSON.parse(String(opciones?.body))).toEqual(datos);
    expect(String(opciones?.body)).not.toContain("fotoPerfilInformada");
  });

  it("PUT distingue foto null explícita, que solicita retirarla", async () => {
    const fetchSimulado = responder(mascota());
    await updatePet(ID_MASCOTA, solicitud({ fotoPerfil: null }));
    expect(JSON.parse(String(fetchSimulado.mock.calls[0]![1]?.body))).toHaveProperty("fotoPerfil", null);
  });

  it("DELETE 204 acepta una respuesta vacía y no manda cuerpo", async () => {
    const fetchSimulado = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchSimulado);
    expect(await deletePet(ID_MASCOTA)).toBeUndefined();
    expect(fetchSimulado.mock.calls[0]![1]?.method).toBe("DELETE");
    expect(fetchSimulado.mock.calls[0]![1]?.body).toBeUndefined();
  });

  it("codifica el identificador sin convertirlo en segmentos o parámetros", async () => {
    const fetchSimulado = responder(mascota());
    await getPet("id/con ?#");
    expect(fetchSimulado.mock.calls[0]![0]).toBe("https://api.mascotas.test/mascotas/id%2Fcon%20%3F%23");
  });

  it.each([400, 403, 404, 409, 500])("propaga HTTP %s, código y mensaje del backend sin fabricar una mascota", async (status) => {
    responder({ codigo: "RECHAZO_CONTROLADO", mensaje: "No se pudo completar la operación", timestamp: "2026-12-05T18:00:00Z" }, status);
    await expect(getPet(ID_MASCOTA)).rejects.toMatchObject({ status, code: "RECHAZO_CONTROLADO", message: "No se pudo completar la operación" });
  });

  it("una desconexión produce un error de red", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Sin conexión"); }));
    await expect(listPets()).rejects.toBeInstanceOf(ApiError);
    await expect(listPets()).rejects.toMatchObject({ kind: "network" });
  });
});

// Pospuesto por decisión del alcance: no validar respuestas incompatibles en ejecución.
describe.skip("Pendiente: validación de respuestas incompatibles del backend", () => {
  it.each([
    ["nombre numérico", { ...mascota(), nombre: 42 }],
    ["nombre null", { ...mascota(), nombre: null }],
    ["peso como texto", { ...mascota(), pesoActual: "3.5" }],
    ["fecha inexistente", { ...mascota(), fechaNacimiento: "2026-02-30" }],
    ["identificador ausente", { nombre: "Luna" }],
    ["respuesta null", null],
  ])("rechaza %s antes de entregarlo como Pet", async (nombreCaso, datos) => {
    responder(datos);
    await expect(getPet(ID_MASCOTA), nombreCaso).rejects.toBeInstanceOf(Error);
  });

  it("listado rechaza un objeto en lugar de un array", async () => {
    responder({ mascotas: [] });
    await expect(listPets()).rejects.toBeInstanceOf(Error);
  });

  it("listado rechaza elementos null", async () => {
    responder([null]);
    await expect(listPets()).rejects.toBeInstanceOf(Error);
  });
});


describe("Transporte del contrato de imagen nuevo y compatibilidad", () => {
  const intenciones: CambioImagen[] = [{ tipo: "avatar", avatarId: "gato-gris" }, { tipo: "foto", url: "https://imagenes.test/a.png" }, { tipo: "quitar" }];
  it.each(intenciones)("POST y PUT envían exactamente la intención $tipo", async (cambioImagen) => {
    const respuesta = mascota({ avatarId: "gato-gris" });
    const fetchSimulado = responder(respuesta);
    const datos = solicitud({ cambioImagen });
    expect(await createPet(datos)).toEqual(respuesta);
    expect(await updatePet(ID_MASCOTA, datos)).toEqual(respuesta);
    expect(fetchSimulado).toHaveBeenCalledTimes(2);
    for (const [indice, metodo] of ["POST", "PUT"].entries()) {
      const [ruta, opciones] = fetchSimulado.mock.calls[indice]!;
      expect(opciones?.method).toBe(metodo);
      expect(ruta).toBe("https://api.mascotas.test/mascotas" + (metodo === "PUT" ? "/" + ID_MASCOTA : ""));
      expect(new Headers(opciones?.headers).get("Authorization")).toBe("Bearer acceso-ficticio");
      expect(JSON.parse(String(opciones?.body))).toEqual(datos);
      expect(JSON.parse(String(opciones?.body))).not.toHaveProperty("fotoPerfil");
      expect(JSON.parse(String(opciones?.body))).not.toHaveProperty("fotoPerfilInformada");
    }
  });
  it("omitir intención no se convierte en quitar ni en foto null", async () => {
    const fetchSimulado = responder(mascota({ avatarId: "gato-gris" }));
    const pedido = solicitud(); delete pedido.fotoPerfil;
    await updatePet(ID_MASCOTA, pedido);
    expect(JSON.parse(String(fetchSimulado.mock.calls[0]![1]?.body))).toEqual(pedido);
    expect(JSON.parse(String(fetchSimulado.mock.calls[0]![1]?.body))).not.toHaveProperty("cambioImagen");
    expect(JSON.parse(String(fetchSimulado.mock.calls[0]![1]?.body))).not.toHaveProperty("fotoPerfil");
  });
  it.each([400, 403, 500])("error %s conserva el mensaje y no intenta refresh ni repite el guardado", async (status) => {
    desconectar();
    const renovar = vi.fn(async () => sesion);
    desconectar = configureApiAuth({ getSession: () => sesion, refreshSession: renovar, onSessionExpired: vi.fn() });
    const fetchSimulado = responder({ codigo: status === 403 ? "PREMIUM_REQUERIDO" : "ERROR_VALIDACION", mensaje: "Imagen rechazada", timestamp: "2026-12-06T18:00:00Z" }, status);
    await expect(updatePet(ID_MASCOTA, solicitud({ cambioImagen: { tipo: "foto", url: "https://imagenes.test/a.png" } })))
      .rejects.toMatchObject({ status, message: "Imagen rechazada" });
    expect(renovar).not.toHaveBeenCalled(); expect(fetchSimulado).toHaveBeenCalledOnce();
  });
});
