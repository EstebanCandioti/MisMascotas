import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PetFormDialog } from "@/features/pets/pet-form-dialog";
import { ApiError } from "@/lib/api/api-error";
import type { PetRequest } from "@/features/pets/types";
import { diferida, ID_PROPIETARIO, mascota, solicitud } from "./datos";

vi.mock("@/features/auth/auth-context", () => ({ useAuth: () => ({ status: "authenticated", user: { idUsuario: ID_PROPIETARIO, esPremium: false } }) }));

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
    await waitFor(() => expect(onSave).toHaveBeenCalledExactlyOnceWith(solicitud()));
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
    expect(onSave).toHaveBeenCalledExactlyOnceWith(solicitud({ nombre: "Ámbar 🐾", especie: "Hámster", notas: "Línea uno\nLínea dos" }));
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
    expect(onSave).toHaveBeenCalledExactlyOnceWith(solicitud({ pesoActual: peso }));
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

  it("CU13: editar perfil no permite modificar directamente el peso clínico", () => {
    formulario(mascota({ pesoActual: 12.4 }));
    const campo = screen.queryByRole("spinbutton", { name: /Peso actual/ }) as HTMLInputElement | null;
    expect(campo === null || campo.disabled || campo.readOnly).toBe(true);
  });

  it("contrato de foto: editar otro campo omite la foto que no se modificó", async () => {
    const { usuario, onSave } = formulario(mascota({ fotoPerfil: "https://imagenes.test/foto-anterior.png" }));
    await usuario.clear(screen.getByRole("textbox", { name: /^Nombre/ }));
    await usuario.type(screen.getByRole("textbox", { name: /^Nombre/ }), "Luna nueva");
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledOnce();
    expect(onSave.mock.calls[0]![0]).not.toHaveProperty("fotoPerfil");
  });

  it("política Premium vigente: Free puede retirar explícitamente una foto previa", async () => {
    const { usuario, onSave } = formulario(mascota({ fotoPerfil: "https://imagenes.test/foto-anterior.png" }));
    const retirar = screen.queryByRole("button", { name: /quitar foto|eliminar foto|retirar foto/i });
    if (retirar) await usuario.click(retirar);
    else await usuario.clear(screen.getByRole("textbox", { name: /Foto de perfil/ }));
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ fotoPerfil: null }));
  });
});
