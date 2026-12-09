import type { Metadata } from "next";
import { PantallaCuidadoCompartido } from "@/features/cuidado-compartido/pantalla-cuidado-compartido";

export const metadata: Metadata = { referrer: "no-referrer" };

export default function CuidadoCompartidoPage() { return <PantallaCuidadoCompartido />; }
