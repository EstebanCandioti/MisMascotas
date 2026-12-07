import { expect, it } from "vitest";
import { obtenerPerfilSobreMascota } from "@/features/permissions/permisos-mascota";
import { vinculo, USUARIO } from "./datos";
const mascota = { idMascota: "m", propietarioId: "otro" };
it.each([
  [USUARIO, { ...mascota, propietarioId: USUARIO }, [], "propietario"],
  [USUARIO, mascota, [vinculo()], "familiar"],
  [USUARIO, mascota, [vinculo({ perfil: "Cuidador" })], "cuidador"],
  [USUARIO, mascota, [vinculo({ activo: false })], "sinAcceso"],
  [USUARIO, mascota, [vinculo({ invitadoId: "ajeno" })], "sinAcceso"],
  [USUARIO, mascota, [vinculo({ propietarioId: "ajeno" })], "sinAcceso"],
  [undefined, mascota, [vinculo()], "sinAcceso"],
  [USUARIO, undefined, [vinculo()], "sinAcceso"],
  [USUARIO, mascota, [], "sinAcceso"],
] as const)("PR01: identidad %s y vínculo contextual (%#)", (usuario, pet, accesos, esperado) => {
  expect(obtenerPerfilSobreMascota(usuario, pet, accesos)).toBe(esperado);
});
it("PR01: una misma cuenta tiene perfiles diferentes sobre tres propietarios", () => {
  const accesos = [vinculo(), vinculo({ propietarioId: "tercero", perfil: "Cuidador" })];
  expect([USUARIO, "otro", "tercero"].map((propietarioId) => obtenerPerfilSobreMascota(USUARIO, { ...mascota, propietarioId }, accesos)))
    .toEqual(["propietario", "familiar", "cuidador"]);
});
