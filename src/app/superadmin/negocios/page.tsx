import type { Metadata } from "next";
import { Store } from "lucide-react";

import { Proximamente } from "@/components/superadmin/proximamente";

export const metadata: Metadata = { title: "Negocios · Superadmin", robots: { index: false } };

export default function NegociosPage() {
  return (
    <Proximamente
      eyebrow="Superadmin / Negocios"
      title="Negocios"
      description="La tabla 360 con filtros por estado, salud, MRR y acciones por cuenta está en preparación. Por ahora, la gestión completa vive en Configuración."
      icon={Store}
    />
  );
}
