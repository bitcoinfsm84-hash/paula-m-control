"use client";

import { RotateCcw } from "lucide-react";

import { BrandMark } from "@/components/layout/brand-mark";
import { Button } from "@/components/ui/button";

/**
 * Error boundary del segmento público de catálogo.
 *
 * Captura errores inesperados de render/hidratación en `/catalogo` y sus
 * subrutas, para que la clienta nunca vea la pantalla técnica de Next.
 */
export default function CatalogoError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex min-h-[62vh] flex-col items-center justify-center py-10 text-center sm:py-14"
    >
      <div className="flex items-center gap-2 text-ink-3">
        <BrandMark className="h-5 w-5 text-ink-3" />
        <span className="font-display text-sm font-semibold tracking-tight text-ink-2">
          Paula M control
        </span>
      </div>

      <p className="eyebrow mt-8">Catálogo</p>
      <h1 className="mt-3 max-w-xl font-display text-display-sm text-ink">
        No pudimos cargar el catálogo
      </h1>
      <p className="mt-3 max-w-md text-sm text-ink-2">
        Parece un problema momentáneo de conexión. Probá de nuevo en unos
        segundos; el link que te compartieron sigue siendo válido.
      </p>

      <Button
        onClick={reset}
        className="mt-7 gap-2"
        iconLeft={
          <RotateCcw aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
        }
      >
        Reintentar
      </Button>
    </div>
  );
}
