"use client";

import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Único componente cliente del catálogo público: el "Volver" del 404.
 *
 * No hay link al área privada: la persona que llegó acá viene de WhatsApp y no
 * tiene (ni necesita) una cuenta. `history.back()` la devuelve a donde estaba;
 * si abrió la pestaña desde cero, el botón simplemente no hace nada.
 */
export function BotonVolver() {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => window.history.back()}
      className="gap-2"
    >
      <ArrowLeft aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
      Volver
    </Button>
  );
}
