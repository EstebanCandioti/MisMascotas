import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { PetFormDialog } from "@/features/pets/pet-form-dialog";
import { ID_PROPIETARIO, mascota } from "./datos";
import type { PetRequest } from "@/features/pets/types";
vi.mock("@/features/auth/auth-context", () => ({ useAuth: () => ({ user: { idUsuario: ID_PROPIETARIO, esPremium: false } }) }));

async function abrir(modo: "Fecha de nacimiento" | "Edad aproximada") {
  const guardar = vi.fn<(solicitud: PetRequest) => Promise<void>>(async () => {});
  render(<PetFormDialog pet={mascota()} onSave={guardar} onClose={vi.fn()} />);
  const usuario = userEvent.setup();
  await usuario.click(screen.getByRole("button", { name: modo }));
  return { guardar, usuario };
}
const nacimiento = () => screen.getByLabelText(/^Fecha de nacimiento/) as HTMLInputElement;
const enviarDirectamente = () => fireEvent.submit(screen.getByRole("button", { name: "Guardar" }).closest("form")!);

it.each(["2026-02-30", "no-es-fecha", ""])("calendario: Guardar no envía nacimiento inexistente, mal formado o vacío %j", async (fecha) => {
  const { guardar, usuario } = await abrir("Fecha de nacimiento");
  fireEvent.change(nacimiento(), { target: { value: fecha } });
  expect(nacimiento().type).toBe("date");
  expect(nacimiento().value).toBe("");
  expect(nacimiento().validity.valueMissing).toBe(true);
  await usuario.click(screen.getByRole("button", { name: "Guardar" }));
  expect(guardar).not.toHaveBeenCalled();
});

it.each(["2026-02-30", "no-es-fecha", ""])("submit directo: no guarda el nacimiento vacío resultante de %j", async (fecha) => {
  const { guardar } = await abrir("Fecha de nacimiento");
  // Se conserva type=date: el control real descarta fechas inexistentes o mal formadas.
  fireEvent.change(nacimiento(), { target: { value: fecha } });
  enviarDirectamente();
  expect(guardar).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toContain("fecha de nacimiento válida");
});

it("submit directo: rechaza nacimiento futuro sin depender de max del calendario", async () => {
  const { guardar } = await abrir("Fecha de nacimiento");
  fireEvent.change(nacimiento(), { target: { value: "2026-12-06" } });
  expect(nacimiento().validity.rangeOverflow).toBe(true);
  enviarDirectamente();
  expect(guardar).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toContain("no puede ser futura");
  expect(nacimiento().value).toBe("2026-12-06");
});

it.each(["-1", "1.5", ""])("submit directo: rechaza edad negativa, fraccionaria o vacía %j", async (edad) => {
  const { guardar } = await abrir("Edad aproximada");
  fireEvent.change(screen.getByRole("spinbutton", { name: /^Edad$/ }), { target: { value: edad } });
  enviarDirectamente();
  expect(guardar).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toContain("edad aproximada válida");
});

it.each(["2024-02-29", "2026-12-05"])("formulario: admite la fecha válida %s y conserva su valor al guardar", async (fecha) => {
  const { guardar, usuario } = await abrir("Fecha de nacimiento");
  fireEvent.change(nacimiento(), { target: { value: fecha } });
  await usuario.click(screen.getByRole("button", { name: "Guardar" }));
  expect(guardar).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ fechaNacimiento: fecha, edadValor: null, edadUnidad: null }));
});

it("submit directo: edad cero sigue siendo válida", async () => {
  const { guardar } = await abrir("Edad aproximada");
  fireEvent.change(screen.getByRole("spinbutton", { name: /^Edad$/ }), { target: { value: "0" } });
  enviarDirectamente();
  expect(guardar).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ fechaNacimiento: null, edadValor: 0, edadUnidad: "anios" }));
});
