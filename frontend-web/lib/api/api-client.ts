import { notificarRechazoAcceso } from "@/lib/api/rechazos-acceso";
import { ApiError, esErrorDeCodigoVerificacion, isBackendErrorBody } from "@/lib/api/api-error";
import type { StoredAuthSession } from "@/lib/auth/session-storage";
import { API_URL } from "@/lib/config/api-config";

// AuthProvider aporta estas operaciones. El cliente HTTP no administra el estado de React.
type OperacionesDeSesion = {
  getSession: () => StoredAuthSession | null;
  refreshSession: (refreshToken: string) => Promise<StoredAuthSession>;
  onSessionExpired: () => void;
};

// Se conservan las opciones de fetch, salvo body: acá se recibe un dato y se convierte a JSON.
type ApiRequestOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
  authenticated?: boolean;
  bearerToken?: string;
  formatoRespuesta?: "json" | "blob";
};

type PeticionPreparada = {
  opcionesHttp: RequestInit;
  tokenDeAccesoUtilizado: string | null;
};

const MARGEN_DE_RENOVACION_MS = 30_000;
const MENSAJE_SESION_VENCIDA = "Tu sesión venció. Iniciá sesión nuevamente.";

let operacionesDeSesion: OperacionesDeSesion | null = null;
let renovacionEnCurso: Promise<StoredAuthSession> | null = null;

/** Conecta la autenticación con el cliente y devuelve la función para desconectarla. */
export function configureApiAuth(operaciones: OperacionesDeSesion): () => void {
  operacionesDeSesion = operaciones;
  return () => {
    // La limpieza de un provider anterior no debe desconectar uno nuevo.
    if (operacionesDeSesion === operaciones) operacionesDeSesion = null;
  };
}

function construirUrlCompleta(ruta: string): string {
  const rutaNormalizada = ruta.startsWith("/") ? ruta : `/${ruta}`;
  return `${API_URL}${rutaNormalizada}`;
}

function requiereRenovacion(fechaDeVencimiento: string): boolean {
  const vencimiento = Date.parse(fechaDeVencimiento);
  // Renovamos con anticipación. Una fecha inválida tampoco permite confiar en el token.
  return !Number.isFinite(vencimiento)
    || vencimiento - Date.now() <= MARGEN_DE_RENOVACION_MS;
}

async function renovarSesion(): Promise<StoredAuthSession> {
  // Las peticiones simultáneas esperan la misma renovación para no rotar el token varias veces.
  if (renovacionEnCurso) return renovacionEnCurso;
  if (!operacionesDeSesion) {
    throw new ApiError("La sesión no está disponible.", { kind: "session-expired" });
  }

  const sesion = operacionesDeSesion.getSession();
  if (!sesion?.refreshToken) {
    operacionesDeSesion.onSessionExpired();
    throw new ApiError(MENSAJE_SESION_VENCIDA, { kind: "session-expired" });
  }

  renovacionEnCurso = operacionesDeSesion.refreshSession(sesion.refreshToken)
    .catch((causa: unknown) => {
      // Si hubo un logout durante la renovación, no lo mostramos como una sesión vencida.
      if (operacionesDeSesion?.getSession()) operacionesDeSesion.onSessionExpired();
      throw new ApiError(MENSAJE_SESION_VENCIDA, {
        kind: "session-expired",
        cause: causa,
      });
    })
    .finally(() => {
      renovacionEnCurso = null;
    });

  return renovacionEnCurso;
}

async function obtenerTokenDeAcceso(): Promise<string> {
  if (!operacionesDeSesion) {
    throw new ApiError("La sesión no está disponible.", { kind: "session-expired" });
  }

  let sesion = operacionesDeSesion.getSession();
  if (!sesion) {
    operacionesDeSesion.onSessionExpired();
    throw new ApiError(MENSAJE_SESION_VENCIDA, { kind: "session-expired" });
  }

  if (requiereRenovacion(sesion.accessTokenExpiraEn)) {
    sesion = await renovarSesion();
  }

  return sesion.accessToken;
}

/** Traduce las opciones del módulo a las opciones HTTP que entiende fetch. */
async function prepararPeticion(opciones: ApiRequestOptions): Promise<PeticionPreparada> {
  const { body: datos, authenticated, bearerToken, formatoRespuesta, ...opcionesHttp } = opciones;
  const encabezados = new Headers(opcionesHttp.headers);
  let tokenDeAccesoUtilizado: string | null = null;

  if (!encabezados.has("Accept")) encabezados.set("Accept", formatoRespuesta === "blob" ? "application/octet-stream" : "application/json");
  if (datos !== undefined) {
    encabezados.set("Content-Type", "application/json");
  }

  // Un token explícito, como el de verificación de código, tiene prioridad sobre la sesión.
  if (bearerToken) {
    encabezados.set("Authorization", `Bearer ${bearerToken}`);
  } else if (authenticated) {
    tokenDeAccesoUtilizado = await obtenerTokenDeAcceso();
    encabezados.set("Authorization", `Bearer ${tokenDeAccesoUtilizado}`);
  }

  const cuerpoSerializado = datos === undefined ? undefined : JSON.stringify(datos);

  return {
    opcionesHttp: {
      ...opcionesHttp,
      headers: encabezados,
      ...(cuerpoSerializado === undefined ? {} : { body: cuerpoSerializado }),
    },
    tokenDeAccesoUtilizado,
  };
}

/** La cancelación incorporada aquí se limita a consultas de lectura que aporten signal. */
function obtenerSignalDeLectura(opciones: Pick<RequestInit, "method" | "signal">): AbortSignal | null | undefined {
  const metodo = (opciones.method ?? "GET").toUpperCase();
  return metodo === "GET" || metodo === "HEAD" ? opciones.signal : null;
}

async function enviarPeticion(ruta: string, opcionesHttp: RequestInit): Promise<Response> {
  try {
    return await fetch(construirUrlCompleta(ruta), opcionesHttp);
  } catch (causa) {
    // Una cancelación intencional no es una desconexión del backend.
    obtenerSignalDeLectura(opcionesHttp)?.throwIfAborted();
    // Los estados HTTP se procesan después; acá se manejan fallos al enviar la petición.
    throw new ApiError("No se pudo conectar con el backend. Verificá que esté iniciado.", {
      kind: "network",
      cause: causa,
    });
  }
}

async function leerCuerpoDeRespuesta(respuesta: Response): Promise<unknown> {
  if (respuesta.status === 204 || respuesta.status === 205) return undefined;
  const texto = await respuesta.text();
  if (!texto) return undefined;

  try {
    return JSON.parse(texto) as unknown;
  } catch {
    // También pueden llegar respuestas de texto, por ejemplo desde un proxy.
    return texto;
  }
}

function leerEsperaEnSegundos(respuesta: Response): number | undefined {
  const valor = respuesta.headers.get("Retry-After")?.trim();
  // Este contrato expresa la espera en segundos enteros. No inventamos un plazo si falta el dato.
  if (!valor || !/^\d+$/.test(valor)) return undefined;
  const segundos = Number(valor);
  return Number.isSafeInteger(segundos) ? segundos : undefined;
}

function crearErrorDeRespuesta(respuesta: Response, cuerpo: unknown): ApiError {
  const retryAfterSeconds = leerEsperaEnSegundos(respuesta);
  if (isBackendErrorBody(cuerpo)) {
    return new ApiError(cuerpo.mensaje, {
      kind: "backend",
      status: respuesta.status,
      code: cuerpo.codigo,
      timestamp: cuerpo.timestamp,
      ...(esErrorDeCodigoVerificacion(cuerpo) ? { intentosRestantes: cuerpo.intentosRestantes } : {}),
      ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
    });
  }

  return new ApiError(`La API respondió con estado ${respuesta.status}.`, {
    kind: "http",
    status: respuesta.status,
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
  });
}

async function prepararReintentoAutenticado(tokenDeAccesoUtilizado: string | null): Promise<void> {
  const tokenActual = operacionesDeSesion?.getSession()?.accessToken;
  // Otra petición puede haber renovado la sesión mientras esperábamos la respuesta.
  // Si ya existe un token diferente, el reintento lo usará sin volver a renovarlo.
  if (!tokenDeAccesoUtilizado || !tokenActual || tokenActual === tokenDeAccesoUtilizado) {
    await renovarSesion();
  }
}

async function procesarRespuesta<TRespuesta>(
  respuesta: Response,
  requiereAutenticacion: boolean,
  signalLectura?: AbortSignal | null,
  formatoRespuesta: "json" | "blob" = "json",
): Promise<TRespuesta> {
  // Los rechazos siguen siendo JSON, aunque el éxito esperado sea un archivo.
  const cuerpo = respuesta.ok && formatoRespuesta === "blob"
    ? await respuesta.blob()
    : await leerCuerpoDeRespuesta(respuesta);
  signalLectura?.throwIfAborted();
  if (!respuesta.ok) {
    if (respuesta.status === 401 && requiereAutenticacion) {
      operacionesDeSesion?.onSessionExpired();
      throw new ApiError(MENSAJE_SESION_VENCIDA, {
        kind: "session-expired",
        status: respuesta.status,
      });
    }
    throw crearErrorDeRespuesta(respuesta, cuerpo);
  }

  // El genérico describe el contrato esperado; no valida el JSON recibido en ejecución.
  return cuerpo as TRespuesta;
}

async function ejecutarPeticion<TRespuesta>(
  ruta: string,
  opciones: ApiRequestOptions,
  esReintento: boolean,
): Promise<TRespuesta> {
  const signalLectura = obtenerSignalDeLectura(opciones);
  signalLectura?.throwIfAborted();
  const peticion = await prepararPeticion(opciones);
  signalLectura?.throwIfAborted();
  const respuesta = await enviarPeticion(ruta, peticion.opcionesHttp);
  signalLectura?.throwIfAborted();
  const requiereAutenticacion = opciones.authenticated === true;

  // Un 401 autenticado permite un solo reintento para evitar ciclos de renovación.
  if (respuesta.status === 401 && requiereAutenticacion && !esReintento) {
    await prepararReintentoAutenticado(peticion.tokenDeAccesoUtilizado);
    signalLectura?.throwIfAborted();
    return ejecutarPeticion<TRespuesta>(ruta, opciones, true);
  }

  if (requiereAutenticacion && (respuesta.status === 403 || respuesta.status === 404)
    && /^\/(mascotas|eventos-clinicos|recordatorios|albumes|fotos)(?:\/|$)/.test(ruta)) {
    notificarRechazoAcceso({ ruta, estado: respuesta.status });
  }
  return procesarRespuesta<TRespuesta>(respuesta, requiereAutenticacion, signalLectura, opciones.formatoRespuesta);
}

/**
 * Punto de entrada para los módulos: reciben datos y definen ruta, método y autenticación.
 * Este cliente prepara la petición, la envía y devuelve el cuerpo de la respuesta.
 * Si no se indica method, fetch utiliza GET.
 */
export function apiRequest<TRespuesta = void>(
  ruta: string,
  opciones: ApiRequestOptions = {},
): Promise<TRespuesta> {
  return ejecutarPeticion<TRespuesta>(ruta, opciones, false);
}

/** Descarga binarios con la misma autenticación, reintento y errores que el resto de la API. */
export function apiRequestBlob(ruta: string, opciones: ApiRequestOptions = {}): Promise<Blob> {
  return ejecutarPeticion<Blob>(ruta, { ...opciones, formatoRespuesta: "blob" }, false);
}
