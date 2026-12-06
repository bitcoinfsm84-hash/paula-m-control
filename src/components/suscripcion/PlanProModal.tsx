"use client";

import { Check, MessageCircle } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import {
  BENEFICIOS_PLAN_PRO,
  PLAN_PRO_PRECIO,
  bajadaPlanPro,
  linkPlanProWhatsApp,
  tituloPlanPro,
  type MotivoPlanPro,
} from "@/lib/planPro";
import { formatearArs } from "@/lib/suscripcion";
import { cn } from "@/lib/utils";

export interface PlanProModalProps {
  open: boolean;
  onClose: () => void;
  /** Punto de conversión (productos, landing, revendedoras o general). */
  motivo?: MotivoPlanPro;
  /** Nombre del comercio para personalizar el mensaje de WhatsApp. */
  nombreComercio?: string | null;
}

/**
 * Modal de conversión al Plan Pro.
 *
 * Se abre al intentar superar el tope de 30 productos o al querer publicar la
 * landing sin Plan Pro. Nunca activa nada por sí solo: el cierre del trato se
 * hace por WhatsApp con el mensaje prearmado.
 */
export function PlanProModal({
  open,
  onClose,
  motivo = "general",
  nombreComercio,
}: PlanProModalProps) {
  const whatsapp = linkPlanProWhatsApp(nombreComercio);
  const precio = `${formatearArs(PLAN_PRO_PRECIO.min)} – ${formatearArs(
    PLAN_PRO_PRECIO.max,
  )} ARS/mes`;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      size="md"
      title={tituloPlanPro(motivo)}
      description={bajadaPlanPro(motivo)}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onClose}>
            Ahora no
          </Button>
          <a
            href={whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className={cn(buttonVariants({ variant: "primary" }), "gap-2")}
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            Activar Plan Pro por WhatsApp
          </a>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="rounded-lg border border-accent/25 bg-accent-soft/40 px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">
            Plan Pro
          </p>
          <p className="mt-1 font-display text-2xl text-ink">{precio}</p>
          <p className="mt-1 text-sm text-ink-2">
            Sin permanencia. Se activa a mano con Franco y queda habilitado en tu
            comercio.
          </p>
        </div>

        <ul className="space-y-3">
          {BENEFICIOS_PLAN_PRO.map((beneficio) => (
            <li key={beneficio.titulo} className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
                <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">
                  {beneficio.titulo}
                </p>
                <p className="text-sm text-ink-2">{beneficio.detalle}</p>
              </div>
            </li>
          ))}
        </ul>

        <p className="rounded-md border border-line bg-surface-2/50 px-3 py-2 text-xs text-ink-2">
          El mensaje de WhatsApp ya viene armado con el nombre de tu comercio.
          Si preferís, también podés pedirlo desde Mi suscripción.
        </p>
      </div>
    </Sheet>
  );
}
