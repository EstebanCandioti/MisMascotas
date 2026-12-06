import { expect, it, vi } from "vitest";
import { desactivarCuenta } from "@/features/account/api";
import { probarHttp } from "../compartido/http";

vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.prueba" }));

probarHttp({
  nombre: "DELETE propio envía Bearer sin ID ni body y admite el 204 vacío",
  llamar: desactivarCuenta, ruta: "/usuario/me", metodo: "DELETE", estado: 204,
});

it("un 409 conserva el código y no repite el DELETE", async () => {
  const enviar = vi.fn(async () => Response.json({ codigo: "DESACTIVACION_NO_CONFIRMADA", mensaje: "La cuenta sigue activa", timestamp: "hoy" }, { status: 409 }));
  vi.stubGlobal("fetch", enviar);
  await expect(desactivarCuenta()).rejects.toMatchObject({ status: 409, code: "DESACTIVACION_NO_CONFIRMADA" });
  expect(enviar).toHaveBeenCalledOnce();
});
