"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Heart } from "lucide-react";

import {
  precioCatalogo,
  preciosProducto,
  urlProducto,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { destacadosDe, MAX_DESTACADOS } from "./carrusel";
import { urlImagenVisible } from "./helpers";
import { ImagenConRespaldo } from "./imagen-con-respaldo";
import { comportamientoScroll } from "./navegacion";

export interface CarruselDestacadosProps {
  negocio: NegocioCatalogo;
  productos: ProductoCatalogo[];
  referido?: string | null;
  /** Compatibilidad con la vidriera; el carrusel compacto no agrega directo. */
  onAgregar?: (producto: ProductoCatalogo) => void;
  cantidadEnCarrito?: (producto: ProductoCatalogo) => number;
  esFavorito?: (producto: ProductoCatalogo) => boolean;
  onFavorito?: (producto: ProductoCatalogo) => void;
}

/**
 * Tira compacta de destacados. No es un segundo escaparate: es un acceso
 * horizontal de una sola fila para que la grilla llegue antes.
 */
export function CarruselDestacados({
  negocio,
  productos,
  referido,
  esFavorito,
  onFavorito,
}: CarruselDestacadosProps) {
  const destacados = useMemo(
    () => destacadosDe(productos, MAX_DESTACADOS),
    [productos],
  );

  const [indice, setIndice] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);

  const total = destacados.length;
  const activo = Math.min(indice, Math.max(0, total - 1));

  const irA = useCallback(
    (destino: number) => {
      if (total === 0) return;
      const siguiente = (destino + total) % total;
      const track = trackRef.current;
      const tarjeta = track?.children[siguiente] as HTMLElement | undefined;
      if (track && tarjeta) {
        const centrado =
          tarjeta.offsetLeft - (track.clientWidth - tarjeta.clientWidth) / 2;
        track.scrollTo({
          left: Math.max(0, centrado),
          behavior: comportamientoScroll(
            window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          ),
        });
      }
      setIndice(siguiente);
    },
    [total],
  );

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    let frame = 0;
    const alScrollear = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const tarjetas = Array.from(track.children) as HTMLElement[];
        let cercana = 0;
        let distancia = Number.POSITIVE_INFINITY;
        tarjetas.forEach((tarjeta, posicion) => {
          const actual = Math.abs(tarjeta.offsetLeft - track.scrollLeft);
          if (actual < distancia) {
            distancia = actual;
            cercana = posicion;
          }
        });
        setIndice(cercana);
      });
    };

    track.addEventListener("scroll", alScrollear, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      track.removeEventListener("scroll", alScrollear);
    };
  }, [total]);

  if (total === 0) return null;

  return (
    <section
      aria-label="Productos destacados"
      className="-mx-3 mt-3 sm:-mx-4 sm:mt-4 lg:mx-0"
    >
      <div className="mb-2 flex items-end justify-between gap-3 px-3 sm:px-0">
        <h2 className="eyebrow">Destacados</h2>
        {total > 1 ? (
          <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-ink-3">
            Deslizá
          </span>
        ) : null}
      </div>

      <div className="relative">
        <div
          ref={trackRef}
          className="flex snap-x snap-mandatory gap-2 overflow-x-auto scroll-px-3 px-3 pb-1 [scrollbar-width:none] [-webkit-overflow-scrolling:touch] [&::-webkit-scrollbar]:hidden sm:scroll-px-0 sm:px-0 overscroll-x-contain touch-pan-x scroll-smooth"
        >
          {destacados.map((producto) => {
            const { oferta } = preciosProducto(producto);
            const imagen =
              urlImagenVisible(producto.imagen_url) ??
              urlImagenVisible(producto.imagenes?.[0]) ??
              "";
            const favorito = esFavorito?.(producto) ?? false;

            return (
              <div
                key={producto.id}
                className="group relative flex w-[72vw] max-w-[300px] shrink-0 snap-center items-center gap-2 rounded-lg border border-line bg-surface p-2 sm:w-[255px]"
              >
                <Link
                  href={urlProducto(
                    negocio.slug,
                    producto.slug ?? producto.id,
                    referido,
                  )}
                  className="focus-ring flex min-w-0 flex-1 items-center gap-2"
                  aria-label={`Ver ${producto.nombre}`}
                >
                  <span className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line bg-surface-2">
                    {imagen ? (
                      <ImagenConRespaldo
                        src={imagen}
                        alt=""
                        respaldo={initials(producto.nombre) || "PM"}
                        loading="lazy"
                        className="h-full w-full object-cover"
                        respaldoClassName="flex h-full w-full items-center justify-center font-display text-lg font-semibold text-ink-3"
                      />
                    ) : (
                      <span className="font-display text-lg font-semibold text-ink-3">
                        {initials(producto.nombre) || "PM"}
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-xs font-semibold leading-tight text-ink group-hover:underline group-hover:underline-offset-2">
                      {producto.nombre}
                    </span>
                    <span className="mt-0.5 flex items-baseline gap-1">
                      {oferta ? (
                        <>
                          <span className="text-[10px] text-ink-3 line-through">
                            {precioCatalogo(producto.precio_venta)}
                          </span>
                          <span className="amount text-sm font-bold text-danger">
                            {precioCatalogo(oferta)}
                          </span>
                        </>
                      ) : (
                        <span className="amount text-sm font-bold text-ink">
                          {precioCatalogo(producto.precio_venta)}
                        </span>
                      )}
                    </span>
                  </span>
                </Link>

                {onFavorito ? (
                  <button
                    type="button"
                    onClick={() => onFavorito(producto)}
                    aria-pressed={favorito}
                    aria-label={
                      favorito
                        ? `Quitar ${producto.nombre} de guardados`
                        : `Guardar ${producto.nombre} para después`
                    }
                    className="focus-ring inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-3 transition hover:bg-surface-2 hover:text-ink"
                  >
                    <Heart
                      aria-hidden="true"
                      className={favorito ? "h-4 w-4 fill-danger text-danger" : "h-4 w-4"}
                      strokeWidth={1.9}
                    />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>

        {total > 1 ? (
          <div className="mt-1 flex items-center justify-center gap-1">
            {destacados.map((producto, posicion) => (
              <button
                key={producto.id}
                type="button"
                onClick={() => irA(posicion)}
                aria-label={`Ir al producto ${posicion + 1}`}
                aria-current={posicion === activo}
                className="inline-flex h-11 w-8 items-center justify-center"
              >
                <span
                  className={cn(
                    "block h-1.5 rounded-full transition-all",
                    posicion === activo ? "w-5 bg-ink" : "w-1.5 bg-line-strong",
                  )}
                />
              </button>
            ))}
          </div>
        ) : null}

        {total > 1 ? (
          <div className="pointer-events-none absolute inset-y-0 right-0 hidden items-center sm:flex">
            <button
              type="button"
              onClick={() => irA(activo - 1)}
              aria-label="Producto anterior"
              className="pointer-events-auto focus-ring mr-1 inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface/95 text-ink shadow-sm transition hover:bg-surface-2"
            >
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => irA(activo + 1)}
              aria-label="Producto siguiente"
              className="pointer-events-auto focus-ring inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface/95 text-ink shadow-sm transition hover:bg-surface-2"
            >
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
