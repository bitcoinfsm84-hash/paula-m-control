import { Gift, Heart, PartyPopper, Sparkles, Wrench } from "lucide-react";

import type { MotivoOcasion } from "@/lib/calendarioEstacional";

const ICONOS = {
  regalo: Gift,
  madre: Heart,
  padre: Wrench,
  nino: PartyPopper,
  generico: Sparkles,
} as const;

/** Insignia sobria de ocasión; no se mueve ni tapa la foto. */
export function InsigniaOcasion({
  etiqueta,
  motivo,
  className = "",
}: {
  etiqueta: string;
  motivo: MotivoOcasion;
  className?: string;
}) {
  const Icono = ICONOS[motivo] ?? Sparkles;
  return (
    <span
      className={`inline-flex w-fit max-w-full items-center gap-1 rounded-full bg-accent-soft/75 px-2 py-0.5 text-[10px] font-semibold leading-tight text-accent ${className}`}
    >
      <Icono
        aria-hidden="true"
        className="h-3 w-3 shrink-0"
        strokeWidth={1.9}
      />
      <span className="truncate">{etiqueta}</span>
    </span>
  );
}
