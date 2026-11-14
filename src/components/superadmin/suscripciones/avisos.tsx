import { AlertTriangle, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

/** Ruta del SQL de la Fase 4 (tablas/RPCs de suscripciones). */
export const SQL_FASE_4 = "supabase/sql/fase4-suscripciones.sql";

/** Cartel ámbar: la base todavía no tiene el SQL de la Fase 4. */
export function AvisoSqlFase4({ detalle }: { detalle?: string }) {
  return (
    <Card tone="amber">
      <div className="flex items-start gap-2 p-4 md:p-5">
        <AlertTriangle
          className="mt-0.5 h-5 w-5 shrink-0 text-amber"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-semibold text-ink">
            Falta aplicar el SQL de la Fase 4
          </p>
          <p className="text-sm text-ink-2">
            Corré{" "}
            <code className="rounded-xs bg-surface px-1 py-0.5 font-mono text-xs">
              {SQL_FASE_4}
            </code>{" "}
            en el SQL Editor de Supabase y recargá esta página.
            {detalle ? ` ${detalle}` : ""}
          </p>
        </div>
      </div>
    </Card>
  );
}

/** Error de carga con reintento (sin exponer el error crudo de la base). */
export function AvisoErrorCarga({
  texto,
  onReintentar,
  reintentando = false,
}: {
  texto: string;
  onReintentar: () => void;
  reintentando?: boolean;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-md border border-danger/40 bg-danger-soft/40 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="flex items-start gap-2 text-sm text-ink-2">
        <AlertTriangle
          className="mt-0.5 h-4 w-4 shrink-0 text-danger"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span>{texto}</span>
      </p>
      <Button
        variant="outline"
        size="sm"
        onClick={onReintentar}
        loading={reintentando}
        iconLeft={<RefreshCw className="h-4 w-4" />}
      >
        Reintentar
      </Button>
    </div>
  );
}
