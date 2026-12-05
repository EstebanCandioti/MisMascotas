import { comprobarContrato } from "../compartido/contratos";

comprobarContrato("FotoResponseDTO", "features/photos/types.ts", "Photo", {"nulos": ["formato", "subidaPorId"]});
comprobarContrato("FotoRequestDTO", "features/photos/types.ts", "PhotoRequest", {"solicitud": true});
