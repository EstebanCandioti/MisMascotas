import { useState } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureApiAuth } from "@/lib/api/api-client";
import { PetFormDialog } from "@/features/pets/pet-form-dialog";
import { PetAvatar } from "@/features/pets/pet-presentation";
import { usePets } from "@/features/pets/use-pets";
import type { Pet, PetRequest } from "@/features/pets/types";
import { diferida, ID_MASCOTA, mascota } from "./datos";

vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.mascotas.test" }));
vi.mock("@/features/auth/auth-context", () => ({ useAuth: () => ({ status: "authenticated", user: { idUsuario: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", esPremium: true } }) }));
const sesion = { accessToken: "acceso-qa-simulado", refreshToken: "refresh-qa-simulado", tipo: "Bearer", accessTokenExpiraEn: "2099-01-01T00:00:00Z" };
let desconectar: () => void;
const renovar = vi.fn(async () => sesion);
beforeEach(() => { desconectar = configureApiAuth({ getSession: () => sesion, refreshSession: renovar, onSessionExpired: vi.fn() }); });
afterEach(() => desconectar());

/** Usa formulario, cliente HTTP y hook reales; únicamente el servidor es una respuesta controlada. */
function AplicacionDePrueba() {
  const mascotas = usePets(true);
  const [modo, setModo] = useState<"crear" | "editar" | null>(null);
  if (mascotas.status !== "success") return <p>Cargando mascotas</p>;
  const actual = mascotas.pets[0];
  const guardar = async (pedido: PetRequest) => {
    if (modo === "editar" && actual) await mascotas.updatePet(actual.idMascota, pedido);
    else await mascotas.createPet(pedido);
    setModo(null);
  };
  return <>
    {actual && <PetAvatar pet={actual} />}
    <button onClick={() => setModo(actual ? "editar" : "crear")}>{actual ? "Editar imagen" : "Crear mascota"}</button>
    {modo && <PetFormDialog {...(modo === "editar" && actual ? { pet: actual } : {})} onClose={() => setModo(null)} onSave={guardar} />}
  </>;
}

describe("Formulario, HTTP y estado compartido de imágenes", () => {
  it("guarda el avatar, usa la respuesta confirmada y lo recupera en un montaje nuevo", async () => {
    const usuario = userEvent.setup();
    let servidor: Pet = mascota({ fotoPerfil: "https://imagenes.test/anterior.png" });
    const confirmado = mascota({ nombre: "Confirmado por servidor", avatarId: "gato-gris" });
    const fetchSimulado = vi.fn<typeof fetch>(async (...[, opciones]) => {
      if ((opciones?.method ?? "GET") === "GET") return Response.json([servidor]);
      servidor = confirmado; return Response.json(confirmado);
    });
    vi.stubGlobal("fetch", fetchSimulado);
    const persistir = vi.spyOn(Storage.prototype, "setItem");
    const vista = render(<AplicacionDePrueba />);
    await usuario.click(await screen.findByRole("button", { name: "Editar imagen" }));
    await usuario.click(screen.getByRole("radio", { name: "Gato gris" }));
    expect(screen.getByLabelText("Luna, Gato").querySelector("img")?.getAttribute("src")).toBe("https://imagenes.test/anterior.png");
    expect(fetchSimulado).toHaveBeenCalledOnce();
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByLabelText("Confirmado por servidor, Gato").querySelector("img")?.getAttribute("src")).toBe("/avatares/gato-gris.svg");
    const [ruta, opciones] = fetchSimulado.mock.calls[1]!;
    expect(ruta).toBe("https://api.mascotas.test/mascotas/" + ID_MASCOTA);
    const cuerpo = JSON.parse(String(opciones?.body));
    expect(cuerpo.cambioImagen).toEqual({ tipo: "avatar", avatarId: "gato-gris" });
    expect(cuerpo).not.toHaveProperty("fotoPerfil");
    expect(new Headers(opciones?.headers).get("Authorization")).toBe("Bearer acceso-qa-simulado");
    expect(window.sessionStorage.length).toBe(0);
    vista.unmount(); render(<AplicacionDePrueba />);
    expect(await screen.findByLabelText("Confirmado por servidor, Gato")).toBeDefined();
    expect(fetchSimulado).toHaveBeenCalledTimes(3);
    expect(persistir).not.toHaveBeenCalled();
  });

  it.each([403, 500, "red"] as const)("un fallo %s conserva el estado y permite recuperar el guardado", async (fallo) => {
    const usuario = userEvent.setup(); const original = mascota({ avatarId: "perro-miel" });
    let rechazar = true;
    const fetchSimulado = vi.fn<typeof fetch>(async (...[, opciones]) => {
      if ((opciones?.method ?? "GET") === "GET") return Response.json([original]);
      if (rechazar) {
        if (fallo === "red") throw new TypeError("Sin conexión");
        return Response.json({ codigo: fallo === 403 ? "PREMIUM_REQUERIDO" : "ERROR_INTERNO", mensaje: "No se pudo guardar la imagen", timestamp: "2026-12-06T18:00:00Z" }, { status: fallo });
      }
      return Response.json(mascota({ avatarId: "gato-gris" }));
    });
    vi.stubGlobal("fetch", fetchSimulado); render(<AplicacionDePrueba />);
    await usuario.click(await screen.findByRole("button", { name: "Editar imagen" }));
    await usuario.type(screen.getByRole("textbox", { name: /Foto de perfil/ }), "https://imagenes.test/nueva.png");
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.getByRole("dialog")).toBeDefined();
    expect(screen.getByLabelText("Luna, Gato").querySelector("img")?.getAttribute("src")).toBe("/avatares/perro-miel.svg");
    expect((screen.getByRole("textbox", { name: /Foto de perfil/ }) as HTMLInputElement).value).toBe("https://imagenes.test/nueva.png");
    expect(fetchSimulado).toHaveBeenCalledTimes(2); expect(renovar).not.toHaveBeenCalled();
    rechazar = false;
    await usuario.click(screen.getByRole("radio", { name: "Gato gris" }));
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByLabelText("Luna, Gato").querySelector("img")?.getAttribute("src")).toBe("/avatares/gato-gris.svg");
    expect(fetchSimulado).toHaveBeenCalledTimes(3);
  });

  it("un guardado pendiente no modifica el contexto ni duplica el envío", async () => {
    const usuario = userEvent.setup(); const pendiente = diferida<Response>();
    const fetchSimulado = vi.fn<typeof fetch>(async (...[, opciones]) => (opciones?.method ?? "GET") === "GET"
      ? Response.json([mascota({ avatarId: "perro-miel" })]) : pendiente.promesa);
    vi.stubGlobal("fetch", fetchSimulado); render(<AplicacionDePrueba />);
    await usuario.click(await screen.findByRole("button", { name: "Editar imagen" }));
    await usuario.click(screen.getByRole("radio", { name: "Gato gris" }));
    await usuario.dblClick(screen.getByRole("button", { name: "Guardar" }));
    expect(fetchSimulado).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText("Luna, Gato").querySelector("img")?.getAttribute("src")).toBe("/avatares/perro-miel.svg");
    await usuario.click(screen.getByRole("radio", { name: "Ave celeste" }));
    expect((screen.getByRole("radio", { name: "Gato gris" }) as HTMLInputElement).checked).toBe(true);
    await act(async () => pendiente.resolver(Response.json(mascota({ avatarId: "gato-gris" }))));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByLabelText("Luna, Gato").querySelector("img")?.getAttribute("src")).toBe("/avatares/gato-gris.svg");
  });

  it("el alta con avatar llega al POST y se representa desde la respuesta", async () => {
    const usuario = userEvent.setup();
    const fetchSimulado = vi.fn<typeof fetch>(async (...[, opciones]) => (opciones?.method ?? "GET") === "GET"
      ? Response.json([]) : Response.json(mascota({ avatarId: "gato-gris" }), { status: 201 }));
    vi.stubGlobal("fetch", fetchSimulado); render(<AplicacionDePrueba />);
    await usuario.click(await screen.findByRole("button", { name: "Crear mascota" }));
    await usuario.type(screen.getByRole("textbox", { name: /^Nombre/ }), "Luna");
    await usuario.type(screen.getByRole("textbox", { name: /^Especie/ }), "Gato");
    await usuario.click(screen.getByRole("radio", { name: "Gato gris" }));
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByLabelText("Luna, Gato").querySelector("img")?.getAttribute("src")).toBe("/avatares/gato-gris.svg");
    expect(fetchSimulado.mock.calls[1]![1]?.method).toBe("POST");
    expect(JSON.parse(String(fetchSimulado.mock.calls[1]![1]?.body)).cambioImagen).toEqual({ tipo: "avatar", avatarId: "gato-gris" });
  });
});
