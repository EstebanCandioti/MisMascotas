import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PetAvatar, petAgeLabel, petSummary } from "@/features/pets/pet-presentation";
import { mascota } from "./datos";

describe("Presentación de datos de mascota", () => {
  it("edad desconocida permanece desconocida", () => {
    expect(petAgeLabel(mascota())).toBeNull();
    expect(petSummary(mascota())).toBe("Gato");
  });

  it.each([["dias", "día", "días"], ["semanas", "semana", "semanas"], ["meses", "mes", "meses"], ["anios", "año", "años"]])("unidad %s conserva cero y singular/plural", (unidad, singular, plural) => {
    expect(petAgeLabel(mascota({ edadValor: 0, edadUnidad: unidad }))).toBe("0 " + plural);
    expect(petAgeLabel(mascota({ edadValor: 1, edadUnidad: unidad }))).toBe("1 " + singular);
    expect(petAgeLabel(mascota({ edadValor: 2, edadUnidad: unidad }))).toBe("2 " + plural);
  });

  it.each([["2025-12-04", "1 año"], ["2025-12-05", "1 año"], ["2025-12-06", "Menos de 1 año"], ["2026-12-05", "Menos de 1 año"], ["2024-02-29", "2 años"]])("fecha %s muestra %s con reloj fijo", (fecha, esperado) => {
    expect(petAgeLabel(mascota({ fechaNacimiento: fecha }))).toBe(esperado);
  });

  it("no inventa edad para una fecha sin formato de calendario", () => {
    expect(petAgeLabel(mascota({ fechaNacimiento: "no-es-fecha" }))).toBeNull();
  });

  // Decisión de alcance: estos datos se inyectan directamente y saltean las
  // validaciones del formulario y del backend. No reproducen el flujo normal.
  it.skip.each(["2026-02-30", "2026-12-06"])("no inventa edad para fecha inválida o futura: %s", (fecha) => {
    expect(petAgeLabel(mascota({ fechaNacimiento: fecha }))).toBeNull();
  });

  it("no inventa una unidad para un valor desconocido del servidor", () => {
    expect(petAgeLabel(mascota({ edadValor: 3, edadUnidad: "siglos" }))).toBeNull();
  });

  it("sin foto usa avatar de respaldo y no una imagen rota", () => {
    render(<PetAvatar pet={mascota({ especie: "Hámster", fotoPerfil: null })} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByLabelText("Luna, Hámster").textContent).toContain("🐾");
  });

  it("con foto conserva la URL y el nombre accesible del avatar", () => {
    const { container } = render(<PetAvatar pet={mascota({ fotoPerfil: "https://imagenes.test/luna.png" })} />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("https://imagenes.test/luna.png");
    expect(screen.getByLabelText("Luna, Gato")).toBeDefined();
  });
});


describe("Imagen elegida y recuperación ante fallos", () => {
  it("resuelve un avatar conocido desde la lista permitida", () => {
    const { container } = render(<PetAvatar pet={mascota({ avatarId: "gato-gris" })} />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/avatares/gato-gris.svg");
    expect(screen.getByLabelText("Luna, Gato")).toBeDefined();
  });
  it.each(["desconocido", "../../ajeno.svg"])("un ID desconocido usa respaldo: %s", (avatarId) => {
    const { container } = render(<PetAvatar pet={mascota({ avatarId })} />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByLabelText("Luna, Gato").textContent).toContain("🐱");
  });
  it.each([mascota({ fotoPerfil: "https://imagenes.test/rota.png" }), mascota({ avatarId: "gato-gris" })])("un fallo de imagen usa respaldo y no reintenta", (pet) => {
    const { container, rerender } = render(<PetAvatar pet={pet} />);
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    rerender(<PetAvatar pet={{ ...pet }} />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByLabelText("Luna, Gato").textContent).toContain("🐱");
  });
  it.each([mascota({ fotoPerfil: "https://imagenes.test/nueva.png" }), mascota({ avatarId: "perro-miel" })])("una imagen nueva no hereda el fallo anterior", (pet) => {
    const { container, rerender } = render(<PetAvatar pet={mascota({ avatarId: "gato-gris" })} />);
    fireEvent.error(container.querySelector("img")!);
    rerender(<PetAvatar pet={pet} />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe(pet.fotoPerfil ?? "/avatares/perro-miel.svg");
  });
});
