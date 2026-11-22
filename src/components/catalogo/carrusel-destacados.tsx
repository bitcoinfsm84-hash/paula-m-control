"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Heart } from "lucide-react";

import {
  urlProducto,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import type { OcasionEstacional } from "@/lib/calendarioEstacional";
import { initials } from "@/lib/format";
import {
  anteriorDestacado,
  destacadosDe,
  etiquetaDestacado,
  siguienteDestacado,
} from "./carrusel";
import { urlImagenVisible } from "./helpers";
import { ImagenConRespaldo } from "./imagen-con-respaldo";

/**
 * Cuadro compacto de destacados para la esquina superior izquierda.
 *
 * Un solo producto por vez: etiqueta, foto completa y título. Sin precio ni
 * botón redundante; rota despacio, se pausa al tocar/interactuar y respeta
 * prefers-reduced-motion.
 */
export function CarruselDestacados({
  negocio,
  productos,
  referido,
  ocasion,
  esFavorito,
  onFavorito,
  onActivoChange,
}: {
  negocio: NegocioCatalogo;
  productos: ProductoCatalogo[];
  referido?: string | null;
  ocasion?: OcasionEstacional | null;
  esFavorito?: (producto: ProductoCatalogo) => boolean;
  onFavorito?: (producto: ProductoCatalogo) => void;
  onActivoChange?: (productoId: string | null) => void;
}) {
  const destacados = useMemo(
    () => destacadosDe(productos, Math.max(1, productos.length)),
    [productos],
  );
  const [indice, setIndice] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [pausadoManual, setPausadoManual] = useState(false);
  const [reducirMovimiento, setReducirMovimiento] = useState(false);

  const total = destacados.length;
  const activo = Math.min(indice, Math.max(0, total - 1));
  const producto = destacados[activo];

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const actualizar = () => setReducirMovimiento(media.matches);
    actualizar();
    media.addEventListener?.("change", actualizar);
    return () => media.removeEventListener?.("change", actualizar);
  }, []);

  useEffect(() => {
    if (total <= 1 || pausado || pausadoManual || reducirMovimiento) return;
    const timer = window.setInterval(() => {
      setIndice((actual) => siguienteDestacado(actual, total));
    }, 6500);
    return () => window.clearInterval(timer);
  }, [pausado, pausadoManual, reducirMovimiento, total]);

  useEffect(() => {
    if (producto) onActivoChange?.(producto.id);
  }, [producto, onActivoChange]);

  const irA = useCallback(
    (destino: number) => {
      if (total === 0) return;
      setPausadoManual(true);
      setIndice(destino);
    },
    [total],
  );

  if (!producto) return null;

  const etiquetaBase = etiquetaDestacado(producto);
  const etiqueta =
    etiquetaBase === "Destacado" && ocasion
      ? ocasion.etiqueta
      : etiquetaBase;
  const imagen =
    urlImagenVisible(producto.imagen_url) ??
    urlImagenVisible(producto.imagenes?.[0]) ??
    "";
  const favorito = esFavorito?.(producto) ?? false;
  const href = urlProducto(
    negocio.slug,
    producto.slug ?? producto.id,
    referido,
  );

  return (
    <section
      aria-label="Productos destacados"
      aria-roledescription="carrusel"
      className="w-full overflow-hidden rounded-xl border border-line bg-surface shadow-sm"
      onPointerEnter={() => setPausado(true)}
      onPointerLeave={() => setPausado(false)}
      onPointerDown={() => setPausadoManual(true)}
      onTouchStart={() => setPausadoManual(true)}
      onFocusCapture={() => setPausado(true)}
      onBlurCapture={() => setPausado(false)}
    >
      <div className="relative">
        <Link
          href={href}
          className="focus-ring relative block aspect-[4/3] overflow-hidden bg-surface-2 p-3"
          aria-label={`Ver ${producto.nombre}`}
        >
          {imagen ? (
            <ImagenConRespaldo
              src={imagen}
              alt={producto.nombre}
              respaldo={initials(producto.nombre) || "PM"}
              loading="lazy"
              className="h-full w-full object-contain"
              respaldoClassName="flex h-full w-full items-center justify-center font-display text-3xl font-semibold text-ink-3"
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center font-display text-3xl font-semibold text-ink-3">
              {initials(producto.nombre) || "PM"}
            </span>
          )}
        </Link>

        <span className="pointer-events-none absolute left-2 top-2 max-w-[calc(100%-4rem)] truncate rounded-full bg-surface/90 px-2 py-1 text-[9px] font-bold uppercase tracking-[0.08em] text-ink shadow-sm">
          {etiqueta}
        </span>

        {onFavorito ? (
          <button
            type="button"
            onClick={() => {
              setPausadoManual(true);
              onFavorito(producto);
            }}
            aria-pressed={favorito}
            aria-label={
              favorito
                ? `Quitar ${producto.nombre} de guardados`
                : `Guardar ${producto.nombre} para después`
            }
            className="focus-ring absolute right-2 top-2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface/90 text-ink-2 shadow-sm transition hover:text-ink"
          >
            <Heart
              aria-hidden="true"
              className={favorito ? "h-4 w-4 fill-danger text-danger" : "h-4 w-4"}
              strokeWidth={1.9}
            />
          </button>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <Link href={href} className="focus-ring min-w-0">
          <h2 className="line-clamp-2 font-display text-sm font-semibold leading-snug text-ink">
            {producto.nombre}
          </h2>
        </Link>
        <span className="shrink-0 text-[10px] font-medium tabular text-ink-3">
          {activo + 1}/{total}
        </span>
      </div>

      {total > 1 ? (
        <div className="flex items-center justify-end gap-0.5 border-t border-line px-2 py-1">
          <button
            type="button"
            onClick={() => irA(anteriorDestacado(activo, total))}
            aria-label="Destacado anterior"
            className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-2 transition hover:bg-surface-2 hover:text-ink"
          >
            <ChevronLeft aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
          </button>
          <button
            type="button"
            onClick={() => irA(siguienteDestacado(activo, total))}
            aria-label="Destacado siguiente"
            className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-2 transition hover:bg-surface-2 hover:text-ink"
          >
            <ChevronRight aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>
      ) : null}
    </section>
  );
}
