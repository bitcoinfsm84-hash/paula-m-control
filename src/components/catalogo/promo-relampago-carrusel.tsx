"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import type { PromoPublica } from "@/lib/promoRelampago";
import { PromoRelampago } from "./promo-relampago";

/**
 * Carrusel compacto de ofertas relámpago simultáneas. La tarjeta interna
 * mantiene la altura de Destacados; acá sólo se controla el índice.
 */
export function PromoRelampagoCarrusel({
  negocio,
  promos,
  referido,
  onCerrar,
}: {
  negocio: Parameters<typeof PromoRelampago>[0]["negocio"];
  promos: PromoPublica[];
  referido?: string | null;
  onCerrar: (productoId: string) => void;
}) {
  const [indice, setIndice] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [reducirMovimiento, setReducirMovimiento] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const actualizar = () => setReducirMovimiento(media.matches);
    actualizar();
    media.addEventListener?.("change", actualizar);
    return () => media.removeEventListener?.("change", actualizar);
  }, []);

  useEffect(() => {
    if (indice >= promos.length) setIndice(0);
  }, [indice, promos.length]);

  useEffect(() => {
    if (promos.length <= 1 || pausado || reducirMovimiento) return;
    const timer = window.setInterval(() => {
      setIndice((actual) => (actual + 1) % promos.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [pausado, promos.length, reducirMovimiento]);

  const actual = promos[Math.min(indice, Math.max(0, promos.length - 1))];
  const total = promos.length;
  const etiqueta = useMemo(
    () => (total > 1 ? `${indice + 1}/${total}` : null),
    [indice, total],
  );

  if (!actual) return null;

  return (
    <div
      className="relative h-full min-h-0"
      onPointerEnter={() => setPausado(true)}
      onPointerLeave={() => setPausado(false)}
      onPointerDown={() => setPausado(true)}
      onPointerUp={() => setPausado(false)}
      onTouchStart={() => setPausado(true)}
      onTouchEnd={() => setPausado(false)}
    >
      <PromoRelampago
        negocio={negocio}
        promo={actual}
        referido={referido}
        compacto
        onCerrar={() => onCerrar(actual.producto.id)}
      />

      {total > 1 ? (
        <div className="absolute right-1.5 top-7 z-30 flex items-center gap-0.5 rounded-full border border-white/15 bg-black/50 px-1 py-0.5 text-white shadow-sm backdrop-blur-sm">
          <button
            type="button"
            aria-label="Oferta relámpago anterior"
            onClick={() => {
              setIndice((valor) => (valor - 1 + total) % total);
            }}
            className="focus-ring inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/20"
          >
            <ChevronLeft aria-hidden="true" className="h-4 w-4" />
          </button>
          {etiqueta ? (
            <span className="min-w-4 text-center text-[8px] font-semibold tabular">
              {etiqueta}
            </span>
          ) : null}
          <button
            type="button"
            aria-label="Oferta relámpago siguiente"
            onClick={() => {
              setIndice((valor) => (valor + 1) % total);
            }}
            className="focus-ring inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/20"
          >
            <ChevronRight aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
