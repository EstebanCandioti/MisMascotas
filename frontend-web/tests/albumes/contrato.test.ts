import { comprobarContrato } from "../compartido/contratos";

comprobarContrato("AlbumResponseDTO", "features/albums/types.ts", "Album", {"nulos": ["descripcion", "creadoPorId"]});
comprobarContrato("AlbumRequestDTO", "features/albums/types.ts", "AlbumRequest", {"solicitud": true});
