import { expect, it } from "vitest";
import { calcularPermisosMascota } from "@/features/permissions/permisos-mascota";
import type { PerfilMascota } from "@/features/permissions/tipos";
// Expectativas explícitas para detectar cambios en la matriz, sin reutilizar sus condiciones.
const casos: Array<[PerfilMascota, boolean, boolean[]]> = [
  ["propietario", false, [true,true,true,true,true,false,true,true,true,false,true]],
  ["propietario", true, [true,true,true,true,true,true,true,true,true,true,true]],
  ["familiar", false, [true,false,false,false,false,false,true,true,true,false,false]],
  ["familiar", true, [true,false,false,false,false,false,true,true,true,false,false]],
  ["cuidador", false, [true,false,false,false,false,false,false,true,false,false,false]],
  ["cuidador", true, [true,false,false,false,false,false,false,true,false,false,false]],
  ["sinAcceso", false, [false,false,false,false,false,false,false,false,false,false,false]],
  ["sinAcceso", true, [false,false,false,false,false,false,false,false,false,false,false]],
];
it.each(casos)("PR02: matriz completa %s Premium=%s", (perfil, premium, valores) => {
  expect(calcularPermisosMascota(perfil, premium)).toEqual(Object.fromEntries([
    "puedeConsultar", "puedeEditarPerfil", "puedeEliminarMascota", "puedeCambiarAvatar", "puedeQuitarImagen", "puedeAsignarFoto",
    "puedeGestionarSalud", "puedeConfirmarRecordatorio", "puedeDesconfirmarRecordatorio", "puedeGestionarMultimedia", "puedeEliminarMultimedia",
  ].map((nombre, i) => [nombre, valores[i]])));
});
