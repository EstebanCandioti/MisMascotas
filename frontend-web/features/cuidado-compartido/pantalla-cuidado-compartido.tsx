"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { SharedView } from "@/components/screens/shared-view";

export function PantallaCuidadoCompartido() {
  const parametros = useSearchParams();
  const router = useRouter();
  const ids = parametros.getAll("invitacionId");
  const id = ids.length === 0 ? null : ids.length === 1 ? ids[0]! : "";
  return <SharedView invitacionId={id} cerrarInvitacion={() => router.replace("/cuidadores")} />;
}
