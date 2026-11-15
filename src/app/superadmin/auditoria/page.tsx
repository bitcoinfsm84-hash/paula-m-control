"use client";

import { PageHeader } from "@/components/ui/page-header";
import { SeccionAuditoria } from "@/components/superadmin/fase1";
import { useAccesoSuperadmin, useAppsNube } from "@/hooks/useUsuarios";

export default function AuditoriaPage() {
  const acceso = useAccesoSuperadmin();
  const apps = useAppsNube(acceso.esSuperadmin === true);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Superadmin / Auditoría"
        title="Auditoría"
        subtitle="Quién hizo qué. Los eventos los escriben triggers del servidor."
      />
      <SeccionAuditoria apps={apps.resultado?.apps ?? []} />
    </div>
  );
}
