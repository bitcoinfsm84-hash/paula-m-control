"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Heart, Plus, ShoppingBag } from "lucide-react";

import {
  precioCatalogo,
  preciosProducto,
  textoCuotas,
  urlProducto,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { destacadosDe, MAX_DESTACADOS } from "./carrusel";
import { urlImagenVisible } from "./helpers";
import { ImagenConRespaldo } from "./imagen-con-respaldo";

export interface CarruselDestacadosProps {
  negocio: NegocioCatalogo;
  productos: ProductoCatalogo[];
  referido?: string | null;
  /** P5c: mismas acciones que la grilla (carrito y favoritos). */
  onAgregar?: (producto: ProductoCatalogo) => void;
  cantidadEnCarrito?: (producto: ProductoCatalogo) => number;
  esFavorito?: (producto: ProductoCatalogo) => boolean;
  onFavorito?: (producto: ProductoCatalogo) => void;
}

/**
 * Carrusel de productos destacados estilo MercadoLibre.
 *
 * Sólo aparecen productos **etiquetados** (más vendido, oferta, nuevo o
 * temporada), con tope de 8; si no hay ninguno, no se muestra (la grilla queda
 * como única superficie y no se duplican productos). La foto va completa
 * (object-contain) y la información debajo, en una tarjeta sólida. En móvil se
 * ve una tarjeta al 85% del ancho; en escritorio entran 3 o 4.
 */
export function CarruselDestacados({
  negocio,
  productos,
  referido,
  onAgregar,
  cantidadEnCarrito,
  esFavorito,
  onFavorito,
}: CarruselDestacadosProps) {
  const destacados = useMemo(
    () => destacadosDe(productos, MAX_DESTACADOS),
    [productos],
  );

  const [indice, setIndice] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [reducirMovimiento, setReducirMovimiento] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const reanudarRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
          behavior: "smooth",
        });
      }
      setIndice(siguiente);
    },
    [total],
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const actualizar = () => setReducirMovimiento(media.matches);
    actualizar();
    media.addEventListener?.("change", actualizar);
    return () => media.removeEventListener?.("change", actualizar);
  }, []);

  useEffect(() => {
    if (total <= 1 || pausado || reducirMovimiento) return;
    const intervalo = window.setInterval(() => {
      irA(activo + 1);
    }, 4000);
    return () => window.clearInterval(intervalo);
  }, [activo, irA, pausado, reducirMovimiento, total]);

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

  useEffect(() => {
    return () => {
      if (reanudarRef.current) clearTimeout(reanudarRef.current);
    };
  }, []);

  if (total === 0) return null;

  const pausarPorToque = () => {
    setPausado(true);
    if (reanudarRef.current) clearTimeout(reanudarRef.current);
    reanudarRef.current = setTimeout(() => setPausado(false), 7000);
  };

  return (
    <section
      aria-label="Productos destacados"
      className="-mx-3 mt-5 sm:-mx-4 sm:mt-6 lg:mx-0"
      onPointerEnter={() => setPausado(true)}
      onPointerLeave={() => setPausado(false)}
    >
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="eyebrow">Destacados</h2>
          <p className="mt-1 text-sm text-ink-2">Lo que más están eligiendo.</p>
        </div>
        <span className="hidden text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3 sm:block">
          Deslizá para ver más
        </span>
      </div>

      <div className="relative">
        <div
          ref={trackRef}
          className="flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-3 px-3 pb-2 [scrollbar-width:none] [-webkit-overflow-scrolling:touch] [&::-webkit-scrollbar]:hidden sm:scroll-px-0 sm:px-0 overscroll-x-contain touch-pan-x scroll-smooth"
          onTouchStart={pausarPorToque}
        >
          {destacados.map((producto) => {
            // Fase 42: plan propio del producto (N x $M) o el total si es legado.
            const { oferta, resumenCuotas } = preciosProducto(producto);
            const esVendido = (producto.etiquetas ?? []).some((etiqueta) =>
              etiqueta.toLowerCase().includes("vendido"),
            );
            const esNuevo = (producto.etiquetas ?? []).some((etiqueta) =>
              etiqueta.toLowerCase().includes("nuevo"),
            );

            return (
              <div
                key={producto.id}
                className="group relative flex w-[85vw] shrink-0 snap-center [scroll-snap-stop:always] flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-sm transition duration-[var(--dur)] ease-paper hover:-translate-y-0.5 hover:shadow-md sm:w-[280px]"
              >
                <Link
                  href={urlProducto(
                    negocio.slug,
                    producto.slug ?? producto.id,
                    referido,
                  )}
                  className="focus-ring flex flex-1 flex-col"
                  aria-label={`Ver ${producto.nombre}`}
                >
                <div className="relative aspect-square w-full overflow-hidden bg-[#f4f4f2]">
                  <ImagenConRespaldo
                    src={urlImagenVisible(producto.imagen_url) ?? ""}
                    alt={producto.nombre}
                    respaldo={initials(producto.nombre) || "PM"}
                    loading="lazy"
                    className="h-full w-full object-contain p-2"
                    respaldoClassName="flex h-full w-full items-center justify-center bg-[#f4f4f2] font-display text-5xl font-semibold text-ink-3"
                  />

                  {esNuevo || oferta || esVendido ? (
                    <div className="absolute left-2 top-2 z-10 flex max-w-[calc(100%-1rem)] flex-wrap gap-1">
                      {oferta ? (
                        <span className="rounded-full bg-danger px-2 py-1 text-[9px] font-bold uppercase tracking-wide text-white shadow-sm">
                          Oferta
                        </span>
                      ) : null}
                      {esNuevo ? (
                        <span className="rounded-full bg-accent px-2 py-1 text-[9px] font-bold uppercase tracking-wide text-white shadow-sm">
                          Nuevo
                        </span>
                      ) : null}
                      {esVendido ? (
                        <span className="rounded-full bg-amber px-2 py-1 text-[9px] font-bold uppercase tracking-wide text-ink shadow-sm">
                          Más vendido
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-1 flex-col gap-1.5 p-3">
                  <h3 className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-snug text-ink group-hover:underline group-hover:underline-offset-4">
                    {producto.nombre}
                  </h3>

                  <div className="mt-auto flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    {oferta ? (
                      <>
                        <span className="text-sm text-ink-3 line-through">
                          {precioCatalogo(producto.precio_venta)}
                        </span>
                        <span className="amount text-xl font-bold leading-none text-danger">
                          {precioCatalogo(oferta)}
                        </span>
                      </>
                    ) : (
                      <span className="amount text-xl font-bold leading-none text-ink">
                        {precioCatalogo(producto.precio_venta)}
                      </span>
                    )}
                  </div>

                  {resumenCuotas ? (
                    <span className="text-[11px] leading-tight text-ink-2">
                      En cuotas: {resumenCuotas}
                    </span>
                  ) : null}

                  <span className="text-[11px] font-medium text-accent">
                    Ver producto →
                  </span>
                </div>
                </Link>

                {onFavorito ? (
                  <button
                    type="button"
                    onClick={() => onFavorito(producto)}
                    aria-pressed={esFavorito?.(producto) ?? false}
                    aria-label={
                      esFavorito?.(producto)
                        ? `Quitar ${producto.nombre} de guardados`
                        : `Guardar ${producto.nombre} para después`
                    }
                    title={
                      esFavorito?.(producto)
                        ? "Quitar de guardados"
                        : "Guardar para después"
                    }
                    className="focus-ring absolute right-2 top-2 z-20 inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface/90 text-ink shadow-sm backdrop-blur-sm transition hover:bg-surface"
                  >
                    <Heart
                      aria-hidden="true"
                      className={
                        esFavorito?.(producto)
                          ? "h-4 w-4 fill-danger text-danger"
                          : "h-4 w-4"
                      }
                      strokeWidth={1.9}
                    />
                  </button>
                ) : null}

                {onAgregar ? (
                  <div className="border-t border-line px-2.5 py-2">
                    <button
                      type="button"
                      onClick={() => onAgregar(producto)}
                      className="focus-ring inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-2 text-[13px] font-semibold text-ink transition hover:border-line-strong hover:bg-surface-2"
                    >
                      {(cantidadEnCarrito?.(producto) ?? 0) > 0 ? (
                        <>
                          <ShoppingBag
                            aria-hidden="true"
                            className="h-4 w-4"
                            strokeWidth={1.9}
                          />
                          En el carrito · {cantidadEnCarrito?.(producto)}
                        </>
                      ) : (
                        <>
                          <Plus
                            aria-hidden="true"
                            className="h-4 w-4"
                            strokeWidth={2}
                          />
                          Agregar
                        </>
                      )}
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {total > 1 ? (
          <div className="mt-2 flex items-center justify-center gap-1.5">
            {destacados.map((producto, posicion) => (
              <button
                key={producto.id}
                type="button"
                onClick={() => irA(posicion)}
                aria-label={`Ir al producto ${posicion + 1}`}
                aria-current={posicion === activo}
                className={cn(
                  "h-1.5 rounded-full transition-all",
                  posicion === activo
                    ? "w-5 bg-ink"
                    : "w-1.5 bg-line-strong hover:bg-ink-3",
                )}
              />
            ))}
          </div>
        ) : null}

        {total > 1 ? (
          <div className="pointer-events-none absolute inset-y-0 right-0 hidden items-center sm:flex">
            <button
              type="button"
              onClick={() => irA(activo - 1)}
              aria-label="Producto anterior"
              className="pointer-events-auto focus-ring mr-1 inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface/95 text-ink shadow-sm transition hover:bg-surface-2"
            >
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => irA(activo + 1)}
              aria-label="Producto siguiente"
              className="pointer-events-auto focus-ring inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface/95 text-ink shadow-sm transition hover:bg-surface-2"
            >
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
