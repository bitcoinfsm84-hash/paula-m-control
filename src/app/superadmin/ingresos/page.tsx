import type { Metadata } from "next";

import { PageHeader } from "@/components/ui/page-header";
import { SuscripcionesPanel } from "@/components/superadmin/suscripciones-panel";
import { CotizacionesCard } from "@/components/superadmin/cotizaciones-card";
import { CuponesPanel, ExportarReporte } from "./tools";

export const metadata: Metadata = {
  title: "Ingresos · Superadmin",
  robots: { index: false, follow: false },
};

export default function IngresosPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Superadmin / Ingresos"
        title="Ingresos"
        subtitle="Planes, estado de cada negocio y billetera prepaga. El recibo se comparte con el dueño."
        action={<ExportarReporte />}
      />
      <CuponesPanel />
      <CotizacionesCard />
      <SuscripcionesPanel />
    </div>
  );
}
