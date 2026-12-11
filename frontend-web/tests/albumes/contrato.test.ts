import { comprobarContrato } from "../compartido/contratos";

comprobarContrato("AlbumResponseDTO", "features/albums/types.ts", "Album", { nulos: ["descripcion", "creadoPorId"], objetos: { mascotas: { dto: "AlbumMascotaResponseDTO" } } });
comprobarContrato("CrearAlbumRequestDTO", "features/albums/types.ts", "AlbumRequest", {"solicitud": true});

comprobarContrato("EditarAlbumRequestDTO", "features/albums/types.ts", "AlbumEditRequest", { solicitud: true });
