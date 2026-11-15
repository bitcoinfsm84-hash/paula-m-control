import type { Metadata } from "next";
import { Wallet } from "lucide-react";

import { Proximamente } from "@/components/superadmin/proximamente";

export const metadata: Metadata = { title: "Ingresos · Superadmin", robots: { index: false } };

export default function IngresosPage() {
  return (
    <Proximamente
      eyebrow="Superadmin / Ingresos"
      title="Ingresos"
      description="La vista de billing con MRR por plan, cobros, renovaciones y movimientos de billetera está en preparación. Las métricas principales ya viven en Overview."
      icon={Wallet}
    />
  );
}
