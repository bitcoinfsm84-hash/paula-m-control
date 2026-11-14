import Link from "next/link";
import { AlertTriangle } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  mensajeBloqueo,
  textoDiasRestantes,
  type MotivoBloqueo,
} from "@/lib/suscripcion";
import { cn } from "@/lib/utils";

export interface BloqueoCardProps {
  motivo: MotivoBloqueo;
  diasRestantes: number;
  /** Título según la acción que se intentó (venta, cliente, …). */
  titulo?: string;
}

/**
 * Pantalla de bloqueo por suscripción para una operación puntual.
 *
 * No es un error técnico: la persona puede ver sus datos y resolverlo cargando
 * saldo. Por eso el tono es ámbar, claro y con dos salidas: la suscripción o el
 * inicio. Se usa en `/ventas/nueva` cuando el plan está vencido o sin saldo.
 */
export function BloqueoCard({
  motivo,
  diasRestantes,
  titulo = "No podés registrar movimientos por ahora",
}: BloqueoCardProps) {
  const vencida = motivo === "vencida";

  return (
    <Card tone="amber">
      <div className="space-y-4 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-amber/30 bg-surface text-amber">
            <AlertTriangle
              aria-hidden="true"
              className="h-5 w-5"
              strokeWidth={1.75}
            />
          </span>
          <div className="min-w-0 space-y-1">
            <p className="eyebrow">Suscripción</p>
            <h2 className="font-display text-title text-ink">{titulo}</h2>
            <p className="text-sm text-ink-2">{mensajeBloqueo(motivo)}</p>
            <p className="text-sm text-amber">
              {textoDiasRestantes(diasRestantes, vencida)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/suscripcion"
            className={cn(
              buttonVariants({ variant: "primary", size: "md" }),
              "gap-2",
            )}
          >
            Ver mi suscripción
          </Link>
          <Link
            href="/"
            className={cn(
              buttonVariants({ variant: "outline", size: "md" }),
              "gap-2",
            )}
          >
            Volver al inicio
          </Link>
        </div>
      </div>
    </Card>
  );
}
