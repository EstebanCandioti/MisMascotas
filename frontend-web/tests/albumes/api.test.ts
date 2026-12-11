import { vi } from "vitest";
import * as api from "@/features/albums/api";
import { album, ID } from "../compartido/datos";
import { probarErrores, probarHttp } from "../compartido/http";
vi.mock("@/lib/config/api-config", () => ({ API_URL: "https://api.prueba" }));
const solicitud = { nombre: "Álbum 🐾", descripcion: null, mascotaIds: [ID] };
probarHttp({ nombre: "listado vacío conserva []", llamar: () => api.listAlbumsByPet(ID), ruta: `/mascotas/${ID}/albumes`, respuesta: [] });
probarHttp({ nombre: "detalle conserva descripción null y cantidad de fotos cero", llamar: () => api.getAlbum(ID), ruta: `/albumes/${ID}`, respuesta: album });
probarHttp({ nombre: "alta conserva Unicode, mascota y descripción null", llamar: () => api.createAlbum(solicitud), ruta: "/albumes", metodo: "POST", cuerpo: solicitud, respuesta: { ...album, ...solicitud }, estado: 201 });
probarHttp({ nombre: "edición conserva cada campo del request", llamar: () => api.updateAlbum(ID, solicitud), ruta: `/albumes/${ID}`, metodo: "PUT", cuerpo: { nombre: solicitud.nombre, descripcion: solicitud.descripcion }, respuesta: { ...album, ...solicitud } });
probarHttp({ nombre: "borrado 204 sin intentar interpretar un JSON", llamar: () => api.deleteAlbum(ID), ruta: `/albumes/${ID}`, metodo: "DELETE", estado: 204 });
probarHttp({ nombre: "el identificador no altera la ruta", llamar: () => api.getAlbum("a/b ?#"), ruta: "/albumes/a%2Fb%20%3F%23", respuesta: album });
probarErrores(() => api.createAlbum(solicitud));

probarHttp({ nombre: "listado global descubre recuerdos sin mascotas activas", llamar: () => api.listAlbums(), ruta: "/albumes", respuesta: [album] });
