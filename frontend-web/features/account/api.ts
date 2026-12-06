import { apiRequest } from "@/lib/api/api-client";

/** Desactiva la cuenta autenticada. El backend confirma la operación con un 204 sin cuerpo. */
export function desactivarCuenta(): Promise<void> {
  return apiRequest<void>("/usuario/me", {
    method: "DELETE",
    authenticated: true,
  });
}
