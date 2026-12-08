"use client";

import { useState } from "react";
import { Moon, Sun } from "lucide-react";

import {
  LandingPublicaView,
  type LandingPublicaViewProps,
} from "@/components/landing/landing-publica-view";
import { cn } from "@/lib/utils";

/**
 * Landing pública con interruptor Día/Noche para el visitante.
 *
 * El modo arranca siempre desde el que configuró la dueña (`landing.modo`) y
 * el cambio del visitante vive solo en memoria: no se guarda en Supabase ni en
 * `localStorage`, y no dispara consultas nuevas.
 */
export function LandingConModo(
  props: Omit<LandingPublicaViewProps, "modo">,
) {
  const [modo, setModo] = useState<"dia" | "noche">(
    props.landing.modo ?? "dia",
  );

  return (
    <>
      <div className="fixed bottom-4 left-4 z-40">
        <div
          role="group"
          aria-label="Cambiar entre día y noche"
          data-testid="landing-toggle-modo"
          className="flex items-center gap-0.5 rounded-full border border-white/25 bg-black/45 p-0.5 text-white shadow-lg backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => setModo("dia")}
            aria-pressed={modo === "dia"}
            className={cn(
              "focus-ring inline-flex min-h-8 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold transition-colors",
              modo === "dia"
                ? "bg-white/90 text-black"
                : "text-white/85 hover:bg-white/10",
            )}
          >
            <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            Día
          </button>
          <button
            type="button"
            onClick={() => setModo("noche")}
            aria-pressed={modo === "noche"}
            className={cn(
              "focus-ring inline-flex min-h-8 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold transition-colors",
              modo === "noche"
                ? "bg-white/90 text-black"
                : "text-white/85 hover:bg-white/10",
            )}
          >
            <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            Noche
          </button>
        </div>
      </div>
      <LandingPublicaView {...props} modo={modo} />
    </>
  );
}
