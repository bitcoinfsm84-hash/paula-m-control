"use client";

import Link from "next/link";
import { ArrowLeft, RotateCcw } from "lucide-react";

import { BrandMark } from "@/components/layout/brand-mark";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Red de contención general para errores de render/hidratación.
 *
 * No reemplaza los guards de acceso ni la lógica de las rutas privadas. Sólo
 * evita que un desfasaje de chunks o un error inesperado muestre la pantalla
 * técnica de Next.
 */
export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="grid min-h-dvh place-items-center bg-paper px-4">
      <div
        role="alert"
        className="flex w-full max-w-md flex-col items-center rounded-xl border border-line bg-surface px-6 py-8 text-center shadow-paper"
      >
        <div className="flex items-center gap-2 text-ink-3">
          <BrandMark className="h-5 w-5 text-ink-3" />
          <span className="font-display text-sm font-semibold tracking-tight text-ink-2">
            Paula M control
          </span>
        </div>

        <p className="eyebrow mt-7">Algo salió mal</p>
        <h1 className="mt-3 font-display text-h2 font-semibold text-ink">
          No pudimos cargar esta pantalla
        </h1>
        <p className="mt-2 text-sm text-ink-2">
          Puede ser un problema momentáneo de conexión o una actualización de la
          app. Tus datos siguen guardados.
        </p>

        <div className="mt-6 flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-center">
          <Link
            href="/inicio"
            className={cn(
              buttonVariants({ variant: "outline", size: "md" }),
              "gap-2",
            )}
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
            Ir al inicio
          </Link>
          <Button
            onClick={reset}
            className="gap-2"
            iconLeft={
              <RotateCcw aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
            }
          >
            Reintentar
          </Button>
        </div>
      </div>
    </div>
  );
}
