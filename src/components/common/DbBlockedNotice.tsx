"use client";

import { RefreshCw, ShieldAlert } from "lucide-react";
import { useDbStatus } from "@/hooks/useDbStatus";

/**
 * Aviso cuando IndexedDB no puede abrir o actualizar la libreta.
 * Evita el peor síntoma posible: una app que se queda cargando para siempre.
 */
export function DbBlockedNotice() {
  const { bloqueada, error, listo, reintentar } = useDbStatus();

  if (listo || !error) return null;

  return (
    <div
      role="alert"
      className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+5.5rem)] z-[70] flex justify-center px-4 lg:bottom-6"
    >
      <div className="animate-rise flex w-full max-w-md items-start gap-3 rounded-xl border border-line bg-surface px-4 py-3 shadow-sheet">
        <ShieldAlert
          aria-hidden="true"
          className="mt-0.5 h-5 w-5 shrink-0 text-amber"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">
            {bloqueada ? "Actualizando la libreta" : "No pudimos abrir la libreta"}
          </p>
          <p className="mt-0.5 text-sm leading-snug text-ink-2">
            {bloqueada
              ? "Actualizando la libreta. Si no tenés otra pestaña abierta, recargá la página."
              : "No pudimos abrir la libreta. Si no tenés otra pestaña abierta, recargá la página."}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="focus-ring mt-2 inline-flex items-center gap-1.5 rounded-sm text-sm font-semibold text-accent underline underline-offset-4"
          >
            Recargar la página
          </button>
        </div>
        <button
          type="button"
          onClick={reintentar}
          className="focus-ring inline-flex shrink-0 items-center gap-1.5 rounded-md bg-accent px-3 py-2 text-sm font-semibold text-surface"
        >
          <RefreshCw aria-hidden="true" className="h-4 w-4" />
          Reintentar
        </button>
      </div>
    </div>
  );
}
