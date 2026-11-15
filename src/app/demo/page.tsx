import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ShieldCheck, Sparkles } from "lucide-react";

import { DemoPanel } from "@/components/demo/demo-panel";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Demo interactiva · Paula M Control",
  description:
    "Recorré el catálogo, las ventas y la caja de Couture Boutique en una demo de solo lectura, sin crear cuenta.",
  robots: { index: false, follow: false },
};

export default function DemoPage() {
  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="border-b border-line/70 bg-paper/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/inicio" className="focus-ring inline-flex items-center gap-2 rounded-md">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-ink font-display text-sm text-paper">
              P
            </span>
            <span className="font-display text-lg">Paula M Control</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="hidden min-h-[40px] items-center rounded-md px-3 text-sm text-ink-2 transition hover:text-ink sm:inline-flex"
            >
              Ingresar
            </Link>
            <Link
              href="/registro"
              className={cn(buttonVariants({ variant: "primary", size: "sm" }), "gap-2")}
            >
              Crear cuenta
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-6 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft px-3 py-1 text-xs font-medium text-accent">
            <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
            Modo demo para inversores
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs text-ink-2">
            <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
            Solo lectura · sin escrituras
          </span>
        </div>

        <div className="mb-7 max-w-2xl">
          <h1 className="font-display text-3xl leading-tight sm:text-4xl">
            Así se ve una boutique funcionando con Paula M Control.
          </h1>
          <p className="mt-3 text-base text-ink-2">
            Catálogo con fotos, ventas del día y cierre de caja de Couture
            Boutique. Todo es de ejemplo: podés tocar, buscar y cambiar de
            pestaña sin miedo a romper nada.
          </p>
        </div>

        <DemoPanel />

        <div className="mt-8 flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-display text-xl">¿Querés tu propia boutique?</p>
            <p className="mt-1 text-sm text-ink-2">
              45 días gratis, sin tarjeta. Tu catálogo público queda listo para
              compartir por WhatsApp.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/inicio"
              className={cn(buttonVariants({ variant: "outline", size: "md" }), "gap-2")}
            >
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              Volver a la landing
            </Link>
            <Link
              href="/registro"
              className={cn(buttonVariants({ variant: "primary", size: "md" }), "gap-2")}
            >
              Probar gratis
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>

      <footer className="border-t border-line/70 py-6 text-center text-xs text-ink-3">
        <p>Paula M Control · demo de solo lectura · datos ficticios</p>
      </footer>
    </div>
  );
}
