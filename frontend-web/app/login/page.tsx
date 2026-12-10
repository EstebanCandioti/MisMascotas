"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { validarDestinoAutenticacion } from "@/lib/auth/navegacion-auth";
import { AuthScreen } from "@/components/auth/auth-screen";
import { useAuth } from "@/features/auth/auth-context";

export default function LoginPage() {
  const { status } = useAuth();
  const router = useRouter();
  const parametros = useSearchParams();
  const destino = validarDestinoAutenticacion(parametros.getAll("returnTo").length === 1 ? parametros.get("returnTo") : null);

  useEffect(() => {
    if (status === "authenticated") router.replace(destino);
  }, [router, status, destino]);

  return <AuthScreen />;
}
