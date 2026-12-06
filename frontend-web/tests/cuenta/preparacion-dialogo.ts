import { afterAll, beforeAll } from "vitest";

/** JSDOM no implementa la capa modal nativa; este adaptador permite probar su ciclo de vida. */
export function prepararDialogoNativo(): void {
  const mostrarOriginal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
  const cerrarOriginal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");
  beforeAll(() => {
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      configurable: true,
      value(this: HTMLDialogElement) { this.setAttribute("open", ""); },
    });
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
      configurable: true,
      value(this: HTMLDialogElement) { this.removeAttribute("open"); },
    });
  });
  afterAll(() => {
    if (mostrarOriginal) Object.defineProperty(HTMLDialogElement.prototype, "showModal", mostrarOriginal);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
    if (cerrarOriginal) Object.defineProperty(HTMLDialogElement.prototype, "close", cerrarOriginal);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
  });
}
