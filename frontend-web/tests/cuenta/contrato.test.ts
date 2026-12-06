import { comprobarContrato } from "../compartido/contratos";

// DELETE /usuario/me no recibe ni devuelve un DTO: su éxito es un 204 vacío.
// Los rechazos 409 y 500 sí comparten este contrato JSON público.
comprobarContrato("ErrorResponse", "lib/api/api-error.ts", "BackendErrorBody", {
  directorio: "Exception", nulos: [],
});
