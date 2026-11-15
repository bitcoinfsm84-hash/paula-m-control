"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

/**
 * Vuelve a la posición exacta del catálogo usando el historial del navegador.
 * Conserva scroll y filtros que el usuario tenía aplicados.
 */
export function VolverAlCatalogo({ fallbackHref }: { fallbackHref: string }) {
  const router = useRouter();

  const volver = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    // Si abrió la ficha directamente desde WhatsApp, no hay historial útil.
    router.push(fallbackHref);
  };

  return (
    <button
      type="button"
      onClick={volver}
      className="focus-ring -ml-2 inline-flex min-h-[44px] items-center gap-2 rounded-md px-2 text-sm font-medium text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
    >
      <ArrowLeft aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
      Volver al catálogo
    </button>
  );
}
