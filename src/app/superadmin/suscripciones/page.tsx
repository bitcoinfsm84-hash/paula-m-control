import type { Metadata } from "next";

import { PanelPro } from "@/components/superadmin/pro/panel-pro";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = {
  title: "Cobros Pro · Superadmin",
  robots: { index: false, follow: false },
};

export default function CobrosProPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Superadmin / Cobros Pro"
        title="Cobros Pro"
        subtitle="Cupos, pagos manuales, garantía de 20 días y cancelación sin permanencia."
      />
      <PanelPro />
    </div>
  );
}
