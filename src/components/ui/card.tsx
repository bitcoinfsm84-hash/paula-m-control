import * as React from "react";
import { cn } from "@/lib/utils";

export type CardTone = "default" | "flat" | "accent" | "amber" | "danger" | "glass";

const cardTones: Record<CardTone, string> = {
  default: "bg-surface border-line shadow-paper",
  flat: "bg-surface border-line",
  accent: "bg-accent-soft/50 border-accent/25",
  amber: "bg-amber-soft/55 border-amber/30",
  danger: "bg-danger-soft/55 border-danger/30",
  /** Vidrio liviano (Fase 90): sin `bg-*`, el material lo pone `.glass-panel`. */
  glass: "glass-panel border-line/80 shadow-paper",
};

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: CardTone;
}

/**
 * Panel de papel: borde hairline, radio de tarjeta (lg) y sombra apenas visible.
 * `flat` elimina la sombra para paneles anidados o densos.
 */
export function Card({ className, tone = "default", ...props }: CardProps) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border text-ink",
        cardTones[tone],
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex flex-col gap-1 p-4 md:p-5", className)}
      {...props}
    />
  );
}

export function CardTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn(
        "text-body font-semibold leading-snug tracking-tight text-ink",
        className,
      )}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-sm text-ink-2", className)} {...props} />;
}

export function CardContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        // Con header arriba el contenido va pegado (pt-0); si es el único
        // bloque de la tarjeta conserva padding superior completo.
        "p-4 pt-0 first:pt-4 md:p-5 md:pt-0 md:first:pt-5",
        className,
      )}
      {...props}
    />
  );
}

export function CardFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2 border-t border-line/80 p-4 md:p-5",
        className,
      )}
      {...props}
    />
  );
}
