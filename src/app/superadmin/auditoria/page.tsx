import type { Metadata } from "next";
import { ScrollText } from "lucide-react";

import { Proximamente } from "@/components/superadmin/proximamente";

export const metadata: Metadata = { title: "Auditoría · Superadmin", robots: { index: false } };

export default function AuditoriaPage() {
  return (
    <Proximamente
      eyebrow="Superadmin / Auditoría"
      title="Auditoría"
      description="El trust center con filtros por fecha, actor y acción, detalle de cambios y exportación está en preparación. La auditoría actual sigue disponible en Configuración."
      icon={ScrollText}
    />
  );
}
