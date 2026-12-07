import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PetFormDialog } from "@/features/pets/pet-form-dialog";
import { ApiError } from "@/lib/api/api-error";
import type { PetRequest } from "@/features/pets/types";
import { diferida, ID_PROPIETARIO, mascota, solicitud } from "./datos";

const sesion = vi.hoisted(() => ({ user: null as { idUsuario: string; esPremium: boolean } | null }));
vi.mock("@/features/auth/auth-context", () => ({ useAuth: () => ({ status: "authenticated", user: sesion.user }) }));
beforeEach(() => { sesion.user = { idUsuario: ID_PROPIETARIO, esPremium: false }; });

function solicitudSinCambioDeFoto(cambios: Partial<PetRequest> = {}) {
  const request = solicitud(cambios);
  delete request.fotoPerfil;
  return request;
}

function formulario(pet?: ReturnType<typeof mascota>) {
  const onSave = vi.fn<(request: PetRequest) => Promise<void>>(async () => {});
  const onClose = vi.fn();
  render(<PetFormDialog {...(pet ? { pet } : {})} onSave={onSave} onClose={onClose} />);
  return { onSave, onClose, usuario: userEvent.setup() };
}

async function minimos(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.type(screen.getByRole("textbox", { name: /^Nombre/ }), "Luna");
  await usuario.type(screen.getByRole("textbox", { name: /^Especie/ }), "Gato");
}

describe("Alta y edición: entradas y resultados declarados", () => {
  it("QA vigente: admite edad desconocida y manda null, nunca edad cero inventada", async () => {
    const { usuario, onSave } = formulario();
    await minimos(usuario);
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledExactlyOnceWith(solicitudSinCambioDeFoto()));
  });

  it.each(["nombre", "especie"])("rechaza %s compuesto solo por espacios", async (campo) => {
    const { usuario, onSave } = formulario();
    await minimos(usuario);
    const entrada = screen.getByRole("textbox", { name: campo === "nombre" ? /^Nombre/ : /^Especie/ });
    await usuario.clear(entrada);
    await usuario.type(entrada, "   ");
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toMatch(/obligatorios/i);
  });

  it("recorta espacios exteriores y conserva Unicode y notas con saltos de línea", async () => {
    const { usuario, onSave } = formulario();
    await usuario.type(screen.getByRole("textbox", { name: /^Nombre/ }), "  Ámbar 🐾  ");
    await usuario.type(screen.getByRole("textbox", { name: /^Especie/ }), "  Hámster  ");
    await usuario.type(screen.getByRole("textbox", { name: /^Notas/ }), "  Línea uno\nLínea dos  ");
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith(solicitudSinCambioDeFoto({ nombre: "Ámbar 🐾", especie: "Hámster", notas: "Línea uno\nLínea dos" }));
  });

  it.each([["Nombre", 100], ["Especie", 50], ["Raza", 100], ["Notas", 255]] as const)("limita %s a %s caracteres y permite el máximo", async (etiqueta, maximo) => {
    const { usuario, onSave } = formulario();
    await minimos(usuario);
    const entrada = screen.getByRole("textbox", { name: new RegExp("^" + etiqueta) });
    await usuario.clear(entrada);
    await usuario.type(entrada, "a".repeat(maximo + 1));
    expect((entrada as HTMLInputElement).value).toHaveLength(maximo);
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it.each([0.01, 0.08, 9999.99])("acepta peso límite válido %s sin redondearlo", async (peso) => {
    const { usuario, onSave } = formulario();
    await minimos(usuario);
    await usuario.type(screen.getByRole("spinbutton", { name: /Peso actual/ }), String(peso));
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith(solicitudSinCambioDeFoto({ pesoActual: peso }));
  });

  it.each(["0", "-1", "0.009", "10000"])("no envía un peso fuera del rango: %s", async (peso) => {
    const { usuario, onSave } = formulario();
    await minimos(usuario);
    await usuario.type(screen.getByRole("spinbutton", { name: /Peso actual/ }), peso);
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).not.toHaveBeenCalled();
  });

  it.each(["dias", "semanas", "meses", "anios"])("edad cero en %s es un valor informado, no ausencia", async (unidad) => {
    const { usuario, onSave } = formulario();
    await minimos(usuario);
    await usuario.click(screen.getByRole("button", { name: "Edad aproximada" }));
    await usuario.type(screen.getByRole("spinbutton", { name: /^Edad$/ }), "0");
    await usuario.selectOptions(screen.getByRole("combobox", { name: "Unidad" }), unidad);
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ edadValor: 0, edadUnidad: unidad, fechaNacimiento: null, fechaAproximada: true }));
  });

  it.each(["-1", "1.5"])("rechaza edad negativa o fraccionaria: %s", async (edad) => {
    const { usuario, onSave } = formulario();
    await minimos(usuario);
    await usuario.click(screen.getByRole("button", { name: "Edad aproximada" }));
    await usuario.type(screen.getByRole("spinbutton", { name: /^Edad$/ }), edad);
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).not.toHaveBeenCalled();
  });

  it.each([["2026-12-05", true], ["2026-12-06", false]] as const)("fecha %s: respeta hoy y el límite futuro", async (fecha, valida) => {
    const { usuario, onSave } = formulario();
    await minimos(usuario);
    await usuario.click(screen.getByRole("button", { name: "Fecha de nacimiento" }));
    fireEvent.change(screen.getByLabelText(/^Fecha de nacimiento/), { target: { value: fecha } });
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledTimes(valida ? 1 : 0);
    if (valida) expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ fechaNacimiento: fecha, edadValor: null, edadUnidad: null }));
  });

  it("al cambiar a No informar descarta la edad manual anterior", async () => {
    const { usuario, onSave } = formulario(mascota({ edadValor: 3, edadUnidad: "meses", fechaAproximada: true }));
    await usuario.click(screen.getByRole("button", { name: "No informar" }));
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ fechaNacimiento: null, edadValor: null, edadUnidad: null, fechaAproximada: false }));
  });

  it("CU13: cancelar no guarda ni modifica el objeto recibido", async () => {
    const original = mascota();
    const { usuario, onSave, onClose } = formulario(original);
    await usuario.clear(screen.getByRole("textbox", { name: /^Nombre/ }));
    await usuario.type(screen.getByRole("textbox", { name: /^Nombre/ }), "Otro nombre");
    await usuario.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
    expect(original.nombre).toBe("Luna");
  });

  it("CU03: error del servidor conserva entradas y permite reintentar", async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new ApiError("Cupo completo", { kind: "backend", status: 403 })).mockResolvedValueOnce(undefined);
    const usuario = userEvent.setup();
    render(<PetFormDialog onSave={onSave} onClose={vi.fn()} />);
    await minimos(usuario);
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Cupo completo");
    expect((screen.getByRole("textbox", { name: /^Nombre/ }) as HTMLInputElement).value).toBe("Luna");
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("un doble clic no duplica el alta mientras el guardado está pendiente", async () => {
    const pendiente = diferida<void>();
    const onSave = vi.fn(() => pendiente.promesa);
    const usuario = userEvent.setup();
    render(<PetFormDialog onSave={onSave} onClose={vi.fn()} />);
    await minimos(usuario);
    await usuario.dblClick(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledOnce();
    expect((screen.getByRole("button", { name: "Cancelar" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => pendiente.resolver(undefined));
  });

  it("RN004: un usuario Free ve bloqueada la modificación de foto", () => {
    formulario();
    const campo = screen.getByRole("textbox", { name: /Foto de perfil/ }) as HTMLInputElement;
    expect(campo.disabled || campo.readOnly, "La validación del backend no sustituye el bloqueo visual requerido").toBe(true);
  });

  it("CU13: el peso registrado queda en solo lectura y se conserva al editar", async () => {
    const { usuario, onSave } = formulario(mascota({ pesoActual: 12.4 }));
    const campo = screen.getByRole("spinbutton", { name: /Peso actual/ }) as HTMLInputElement;
    expect(campo.readOnly).toBe(true);
    expect(campo.classList.contains("campo-solo-lectura")).toBe(true);
    expect(screen.getByText(/Para actualizar el peso/).textContent).toContain("eventos clínicos");
    await usuario.type(campo, "99");
    expect(campo.value).toBe("12.4");
    // Aunque se altere el DOM, el envío conserva el valor registrado.
    fireEvent.change(campo, { target: { value: "99" } });
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ pesoActual: 12.4 }));
  });

  it("permite completar el peso inicial al editar una mascota que no tiene peso", async () => {
    const { usuario, onSave } = formulario(mascota({ pesoActual: null }));
    const campo = screen.getByRole("spinbutton", { name: /Peso actual/ }) as HTMLInputElement;
    expect(campo.readOnly).toBe(false);
    await usuario.type(campo, "4.2");
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ pesoActual: 4.2 }));
  });

  it("contrato de foto: editar otro campo omite la foto que no se modificó", async () => {
    const { usuario, onSave } = formulario(mascota({ fotoPerfil: "https://imagenes.test/foto-anterior.png" }));
    await usuario.clear(screen.getByRole("textbox", { name: /^Nombre/ }));
    await usuario.type(screen.getByRole("textbox", { name: /^Nombre/ }), "Luna nueva");
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledOnce();
    expect(onSave.mock.calls[0]![0]).not.toHaveProperty("fotoPerfil");
    expect(onSave.mock.calls[0]![0]).not.toHaveProperty("cambioImagen");
  });

  it("política Premium vigente: Free puede retirar explícitamente una foto previa", async () => {
    const { usuario, onSave } = formulario(mascota({ fotoPerfil: "https://imagenes.test/foto-anterior.png" }));
    await usuario.click(screen.getByRole("button", { name: "Quitar foto" }));
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ cambioImagen: { tipo: "quitar" } }));
  });
  it.each([false, true])("sin cambios de foto se omite también para Premium=%s", async (esPremium) => {
    sesion.user!.esPremium = esPremium;
    const { usuario, onSave } = formulario(mascota({ fotoPerfil: "https://imagenes.test/original.png" }));
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave.mock.calls[0]![0]).not.toHaveProperty("fotoPerfil");
    expect(onSave.mock.calls[0]![0]).not.toHaveProperty("cambioImagen");
  });

  it.each([undefined, "https://imagenes.test/original.png"])("Premium puede agregar o cambiar la foto previa: %s", async (fotoAnterior) => {
    sesion.user!.esPremium = true;
    const { usuario, onSave } = formulario(fotoAnterior ? mascota({ fotoPerfil: fotoAnterior }) : undefined);
    if (!fotoAnterior) await minimos(usuario);
    const campo = screen.getByRole("textbox", { name: /Foto de perfil/ });
    await usuario.clear(campo);
    await usuario.type(campo, "https://imagenes.test/nueva.png");
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ cambioImagen: { tipo: "foto", url: "https://imagenes.test/nueva.png" } }));
  });

  it("Free no envía una URL nueva aunque se altere el campo deshabilitado", async () => {
    const { usuario, onSave } = formulario();
    await minimos(usuario);
    fireEvent.change(screen.getByRole("textbox", { name: /Foto de perfil/ }), { target: { value: "https://imagenes.test/nueva.png" } });
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Premium");
  });

  it("no habilita la foto mientras el perfil no está disponible", () => {
    sesion.user = null;
    formulario();
    expect((screen.getByRole("textbox", { name: /Foto de perfil/ }) as HTMLInputElement).disabled).toBe(true);
  });

  it("el Premium del cuidador no habilita cambiar la foto de otra persona", () => {
    sesion.user!.esPremium = true;
    formulario(mascota({ propietarioId: "otro-propietario" }));
    expect((screen.getByRole("textbox", { name: /Foto de perfil/ }) as HTMLInputElement).disabled).toBe(true);
  });

});


describe("Integración del selector de imagen con el formulario", () => {
  it.each(["Perro miel", "Perro con manchas", "Gato gris", "Gato rayado", "Ave celeste", "Ave con cresta", "Conejo crema", "Conejo con oreja doblada"])("Free crea usando %s", async (nombre) => {
    const { usuario, onSave } = formulario();
    await minimos(usuario);
    const radio = screen.getByRole("radio", { name: nombre }) as HTMLInputElement;
    await usuario.click(radio);
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ ...solicitudSinCambioDeFoto(), cambioImagen: { tipo: "avatar", avatarId: radio.value } });
    expect(onSave.mock.calls[0]![0]).not.toHaveProperty("fotoPerfil");
    expect(onSave.mock.calls[0]![0]).not.toHaveProperty("avatarId");
  });

  it.each([false, true])("reemplaza foto por avatar, Premium=%s", async (esPremium) => {
    sesion.user!.esPremium = esPremium;
    const { usuario, onSave } = formulario(mascota({ fotoPerfil: "https://imagenes.test/anterior.png" }));
    await usuario.click(screen.getByRole("radio", { name: "Gato gris" }));
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ ...solicitudSinCambioDeFoto(), cambioImagen: { tipo: "avatar", avatarId: "gato-gris" } });
  });

  it("Premium reemplaza avatar por foto", async () => {
    sesion.user!.esPremium = true;
    const { usuario, onSave } = formulario(mascota({ avatarId: "gato-gris" }));
    await usuario.type(screen.getByRole("textbox", { name: /Foto de perfil/ }), "https://imagenes.test/nueva.png");
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ ...solicitudSinCambioDeFoto(), cambioImagen: { tipo: "foto", url: "https://imagenes.test/nueva.png" } });
  });

  it.each([null, "gato-gris"])("editar sin modificar avatar %s omite la intención", async (avatarId) => {
    const { usuario, onSave } = formulario(mascota({ avatarId }));
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith(solicitudSinCambioDeFoto());
  });

  it.each(["avatar", "foto"])("volver a la imagen original %s omite la intención", async (tipo) => {
    const original = tipo === "avatar" ? mascota({ avatarId: "gato-gris" }) : mascota({ fotoPerfil: "https://imagenes.test/anterior.png" });
    const { usuario, onSave } = formulario(original);
    await usuario.click(screen.getByRole("radio", { name: "Perro miel" }));
    await usuario.click(screen.getByRole("radio", { name: tipo === "avatar" ? "Gato gris" : "Conservar foto actual" }));
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith(solicitudSinCambioDeFoto());
  });

  it("quitar avatar envía la intención quitar", async () => {
    const { usuario, onSave } = formulario(mascota({ avatarId: "gato-gris" }));
    await usuario.click(screen.getByRole("button", { name: "Quitar avatar" }));
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ ...solicitudSinCambioDeFoto(), cambioImagen: { tipo: "quitar" } });
  });

  it("cancelar la selección conserva el objeto original y no guarda", async () => {
    const original = mascota({ avatarId: "gato-gris" });
    const { usuario, onSave, onClose } = formulario(original);
    await usuario.click(screen.getByRole("radio", { name: "Perro miel" }));
    await usuario.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onSave).not.toHaveBeenCalled(); expect(onClose).toHaveBeenCalledOnce();
    expect(original.avatarId).toBe("gato-gris"); expect(original.fotoPerfil).toBeNull();
  });

  it.each([403, 500])("HTTP %s conserva la selección y permite reintentar con avatar", async (status) => {
    sesion.user!.esPremium = true;
    const usuario = userEvent.setup();
    const onSave = vi.fn().mockRejectedValueOnce(new ApiError("Rechazo de imagen", { kind: "backend", status })).mockResolvedValueOnce(undefined);
    const onClose = vi.fn();
    render(<PetFormDialog pet={mascota({ avatarId: "gato-gris" })} onSave={onSave} onClose={onClose} />);
    await usuario.type(screen.getByRole("textbox", { name: /Foto de perfil/ }), "https://imagenes.test/nueva.png");
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Rechazo de imagen");
    expect((screen.getByRole("textbox", { name: /Foto de perfil/ }) as HTMLInputElement).value).toBe("https://imagenes.test/nueva.png");
    expect(onClose).not.toHaveBeenCalled();
    await usuario.click(screen.getByRole("radio", { name: "Perro miel" }));
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(onSave.mock.calls[1]![0]).toEqual({ ...solicitudSinCambioDeFoto(), cambioImagen: { tipo: "avatar", avatarId: "perro-miel" } });
  });

  it("bloquea el selector y el doble envío mientras guarda", async () => {
    const pendiente = diferida<void>(); const usuario = userEvent.setup();
    const onSave = vi.fn(() => pendiente.promesa);
    render(<PetFormDialog pet={mascota({ avatarId: "gato-gris" })} onSave={onSave} onClose={vi.fn()} />);
    await usuario.dblClick(screen.getByRole("button", { name: "Guardar" }));
    await usuario.click(screen.getByRole("radio", { name: "Perro miel" }));
    expect((screen.getByRole("radio", { name: "Gato gris" }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("button", { name: "Cancelar" }) as HTMLButtonElement).disabled).toBe(true);
    expect(onSave).toHaveBeenCalledOnce();
    await act(async () => pendiente.resolver(undefined));
  });

  it("el cuidador Premium no puede cambiar la imagen alterando el DOM", async () => {
    sesion.user!.esPremium = true;
    const { usuario, onSave } = formulario(mascota({ propietarioId: "otro", avatarId: "gato-gris" }));
    await usuario.click(screen.getByRole("radio", { name: "Perro miel" }));
    expect((screen.getByRole("radio", { name: "Gato gris" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.change(screen.getByRole("textbox", { name: /Foto de perfil/ }), { target: { value: "https://imagenes.test/nueva.png" } });
    fireEvent.submit(screen.getByRole("button", { name: "Guardar" }).closest("form")!);
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("propietario");
  });

  it("el grupo de avatares permite navegar con teclado", async () => {
    const { usuario } = formulario(mascota({ avatarId: "perro-miel" }));
    screen.getByRole("radio", { name: "Perro miel" }).focus();
    await usuario.keyboard("{ArrowRight}");
    const siguiente = screen.getByRole("radio", { name: "Perro con manchas" }) as HTMLInputElement;
    expect(document.activeElement).toBe(siguiente); expect(siguiente.checked).toBe(true);
  });

  it.each(["ftp://imagenes.test/a.png", "https://imagenes.test:65536/a.png", "https://imagenes.test/" + "a".repeat(256)])("rechaza URL nueva inválida %s", async (url) => {
    sesion.user!.esPremium = true;
    const { onSave } = formulario(mascota());
    fireEvent.change(screen.getByRole("textbox", { name: /Foto de perfil/ }), { target: { value: url } });
    fireEvent.submit(screen.getByRole("button", { name: "Guardar" }).closest("form")!);
    expect(onSave).not.toHaveBeenCalled(); expect(screen.getByRole("alert").textContent).toContain("URL");
  });

  it("acepta longitud 255 y puerto 65535", async () => {
    sesion.user!.esPremium = true;
    const { onSave } = formulario(mascota());
    const prefijo = "https://imagenes.test:65535/"; const url = prefijo + "a".repeat(255 - prefijo.length);
    fireEvent.change(screen.getByRole("textbox", { name: /Foto de perfil/ }), { target: { value: url } });
    fireEvent.submit(screen.getByRole("button", { name: "Guardar" }).closest("form")!);
    await waitFor(() => expect(onSave).toHaveBeenCalledExactlyOnceWith({ ...solicitudSinCambioDeFoto(), cambioImagen: { tipo: "foto", url } }));
  });
});
