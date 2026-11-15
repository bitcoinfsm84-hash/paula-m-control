"use client";

import {
  ArrowRight,
  CalendarDays,
  Flame,
  Sparkles,
  Tag,
} from "lucide-react";

import type { FiltroPromocion } from "@/lib/catalogo";
import { cn } from "@/lib/utils";

export type { FiltroPromocion };

interface Promocion {
  id: FiltroPromocion;
  eyebrow: string;
  titulo: string;
  detalle: string;
  fondo: string;
  icono: typeof Tag;
}

const PROMOCIONES: Promocion[] = [
  {
    id: "ofertas",
    eyebrow: "Ofertas de la semana",
    titulo: "Hasta 30% OFF",
    detalle: "Piezas seleccionadas",
    fondo:
      "bg-gradient-to-br from-[#7F2E25] via-[#A84636] to-[#D87863]",
    icono: Tag,
  },
  {
    id: "novedades",
    eyebrow: "Recién llegados",
    titulo: "Novedades",
    detalle: "Lo último en la vidriera",
    fondo:
      "bg-gradient-to-br from-[#103E32] via-[#0C5C46] to-[#3F8F72]",
    icono: Sparkles,
  },
  {
    id: "vendidos",
    eyebrow: "Los favoritos",
    titulo: "Más vendidos",
    detalle: "Los que todas eligen",
    fondo:
      "bg-gradient-to-br from-[#7A5018] via-[#B47A24] to-[#D9A441]",
    icono: Flame,
  },
  {
    id: "temporada",
    eyebrow: "Nueva temporada",
    titulo: "Nueva Temporada",
    detalle: "Una selección para estrenar",
    fondo:
      "bg-gradient-to-br from-[#26323D] via-[#3E5363] to-[#718796]",
    icono: CalendarDays,
  },
];

export function CarruselPromociones({
  activo,
  onSeleccionar,
}: {
  activo: FiltroPromocion | null;
  onSeleccionar: (filtro: FiltroPromocion) => void;
}) {
  return (
    <section aria-labelledby="promociones-titulo" className="mt-6 sm:mt-8">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 id="promociones-titulo" className="eyebrow">
            En tendencia
          </h2>
          <p className="mt-1 text-sm text-ink-2">
            Deslizá y elegí una selección.
          </p>
        </div>
        <span className="hidden text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3 sm:block">
          Deslizá para ver más
        </span>
      </div>

      <ul
        className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:-mx-0 sm:px-0"
        aria-label="Promociones del catálogo"
      >
        {PROMOCIONES.map((promo) => {
          const Icono = promo.icono;
          const seleccionado = activo === promo.id;

          return (
            <li key={promo.id} className="shrink-0 snap-center">
            <button
              type="button"
              aria-pressed={seleccionado}
              aria-label={`Filtrar por ${promo.titulo}: ${promo.detalle}`}
              onClick={() => onSeleccionar(promo.id)}
              className={cn(
                "group relative h-32 w-[86vw] shrink-0 snap-center overflow-hidden rounded-2xl border border-white/15 p-4 text-left text-white shadow-md transition duration-[var(--dur)] ease-paper hover:-translate-y-0.5 hover:shadow-lg focus-ring",
                "sm:w-[300px]",
                promo.fondo,
                seleccionado && "ring-2 ring-ink ring-offset-2 ring-offset-paper",
              )}
            >
              <span
                aria-hidden="true"
                className="absolute -right-7 -top-8 h-28 w-28 rounded-full border border-white/15 bg-white/10"
              />
              <span
                aria-hidden="true"
                className="absolute -bottom-12 -right-2 h-24 w-24 rounded-full border border-white/10 bg-black/10"
              />

              <span className="relative flex h-full flex-col justify-between">
                <span>
                  <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white/80">
                    <Icono aria-hidden="true" className="h-3.5 w-3.5" />
                    {promo.eyebrow}
                  </span>
                  <span className="mt-1.5 block font-display text-2xl font-semibold leading-none tracking-tight">
                    {promo.titulo}
                  </span>
                  <span className="mt-1 block text-xs text-white/80">
                    {promo.detalle}
                  </span>
                </span>

                <span className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                  <span className="rounded-full border border-white/25 bg-white/10 px-2.5 py-1 backdrop-blur-sm">
                    {seleccionado ? "Filtro aplicado" : "Ver selección"}
                  </span>
                  <ArrowRight
                    aria-hidden="true"
                    className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                  />
                </span>
              </span>
            </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
