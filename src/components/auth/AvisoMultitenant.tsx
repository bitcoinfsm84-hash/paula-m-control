"use client";

import { useState } from "react";
import { AlertTriangle, X } from "lucide-react";

import { useAcceso } from "./AccesoProvider";

/**
 * Aviso chico y descartable del modo legado.
 *
 * Aparece cuando Supabase todavía no tiene aplicado el SQL multi-tenant
 * (tablas `negocios` / `miembros_negocio`). No bloquea nada: la app sigue
 * funcionando como antes, pero hay que saber que el aislamiento entre negocios
 * todavía no está activo. No confundir con `MigrationNotice`, que avisa la
 * importación de los datos del modo invitado.
 */
export function AvisoMultitenant() {
  const { sinMigracion } = useAcceso();
  const [descartado, setDescartado] = useState(false);

  if (!sinMigracion || descartado) return null;

  return (
    <div
      role="status"
      className="mb-4 flex items-start gap-2 rounded-md border border-amber/40 bg-amber-soft/60 px-3 py-2.5"
    >
      <AlertTriangle
        aria-hidden="true"
        className="mt-0.5 h-4 w-4 shrink-0 text-amber"
      />
      <p className="min-w-0 flex-1 text-sm text-ink">
        Falta aplicar la migración multi-tenant en Supabase (negocios y roles).
        La app sigue en modo anterior.
      </p>
      <button
        type="button"
        onClick={() => setDescartado(true)}
        aria-label="Descartar aviso de migración"
        className="focus-ring -my-2 -mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
      >
        <X aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
}
