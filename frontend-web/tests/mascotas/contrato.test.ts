import { comprobarContrato } from "../compartido/contratos";

comprobarContrato("MascotaResponseDTO", "features/pets/types.ts", "Pet", {"nulos": ["raza", "fechaNacimiento", "edadValor", "edadUnidad", "fotoPerfil", "pesoActual", "notas"]});
comprobarContrato("MascotaRequestDTO", "features/pets/types.ts", "PetRequest", {"solicitud": true});
