import type { Metadata } from "next";
import type { ReactNode } from "react";

// También aplica la política al navegar por cliente, sin pedir otro documento HTML.
export const metadata: Metadata = { referrer: "no-referrer" };
export default function LoginLayout({ children }: { children: ReactNode }) { return children; }
