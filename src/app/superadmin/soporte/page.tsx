"use client";

import { PageHeader } from "@/components/ui/page-header";
import { SeccionSoporte } from "@/components/superadmin/fase1";
import { useAccesoSuperadmin, useUsuariosNube } from "@/hooks/useUsuarios";

export default function SoportePage() {
  const acceso = useAccesoSuperadmin();
  const cuentas = useUsuariosNube(acceso.esSuperadmin === true);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Superadmin / Soporte"
        title="Soporte"
        subtitle="Impersonación auditada. Cada acceso a una cuenta queda registrado."
      />
      <SeccionSoporte cuentas={cuentas.resultado?.usuarios ?? []} />
    </div>
  );
}
