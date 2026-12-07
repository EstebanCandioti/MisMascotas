import { comprobarContrato } from "../compartido/contratos";

comprobarContrato("MascotaResponseDTO", "features/pets/types.ts", "Pet", {"nulos": ["raza", "fechaNacimiento", "edadValor", "edadUnidad", "fotoPerfil", "avatarId", "pesoActual", "notas"]});
comprobarContrato("MascotaRequestDTO", "features/pets/types.ts", "PetRequest", { solicitud: true, sinNull: ["cambioImagen"], objetos: {
  cambioImagen: { dto: "CambioImagenDTO", solicitud: true, obligatorios: ["tipo"], sinNull: ["tipo"],
    inclusionNull: "NON_NULL", creadorDelegado: true },
} });
