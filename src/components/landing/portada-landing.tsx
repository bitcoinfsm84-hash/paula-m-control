"use client";

import { cn } from "@/lib/utils";

/**
 * Portada responsive sin JS de viewport: el navegador elige una sola imagen.
 * Si falta la móvil se usa la de PC; si sólo hay móvil, se usa para ambas.
 */
export function PortadaLanding({
  pc,
  movil,
  alt = "",
  className,
}: {
  pc: string | null | undefined;
  movil?: string | null;
  alt?: string;
  className?: string;
}) {
  const principal = (pc || movil || "").trim();
  if (!principal) return null;
  const paraMovil = (movil || principal).trim();

  return (
    <picture>
      {paraMovil !== principal ? (
        <source media="(max-width: 640px)" srcSet={paraMovil} />
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={principal} alt={alt} className={cn(className)} />
    </picture>
  );
}
