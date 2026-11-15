"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";

import {
  precioCatalogo,
  urlProducto,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { urlImagenVisible } from "./helpers";
import { ImagenConRespaldo } from "./imagen-con-respaldo";

export interface CarruselDestacadosProps {
  negocio: NegocioCatalogo;
  productos: ProductoCatalogo[];
  referido?: string | null;
}

/**
 * Hero slider de productos destacados.
 *
 * Prioriza productos con etiqueta `mas_vendido` u `oferta`; si no hay, usa los
 * primeros productos con foto. Rota cada 4 segundos, se puede deslizar en
 * móvil y pausa al interactuar. Respeta `prefers-reduced-motion`.
 */
export function CarruselDestacados({
  negocio,
  productos,
  referido,
}: CarruselDestacadosProps) {
  const destacados = useMemo(() => {
    const conFoto = productos.filter(
      (producto) =>
        Boolean(producto.imagen_url?.trim()) && producto.stock_actual > 0,
    );

    const prioridad = conFoto.filter((producto) => {
      const etiquetas = (producto.etiquetas ?? []).map((etiqueta) =>
        etiqueta.toLowerCase(),
      );
      return etiquetas.some(
        (etiqueta) =>
          etiqueta.includes("vendido") || etiqueta.includes("oferta"),
      );
    });

    return (prioridad.length > 0 ? prioridad : conFoto).slice(0, 5);
  }, [productos]);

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
      if (track) {
        track.scrollTo({
          left: siguiente * track.clientWidth,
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
        const ancho = track.clientWidth;
        if (!ancho) return;
        const nuevo = Math.round(track.scrollLeft / ancho);
        setIndice(Math.max(0, Math.min(total - 1, nuevo)));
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
      <div className="relative h-64 overflow-hidden rounded-none border border-line bg-surface-2 shadow-md sm:h-80 sm:rounded-2xl">
        <div
          ref={trackRef}
          className="flex h-full w-full snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          onTouchStart={pausarPorToque}
          aria-live={pausado ? "polite" : "off"}
        >
          {destacados.map((producto, posicion) => (
            <Link
              key={producto.id}
              href={urlProducto(
                negocio.slug,
                producto.slug ?? producto.id,
                referido,
              )}
              className="focus-ring relative h-full min-w-full snap-center overflow-hidden"
              aria-label={`Ver ${producto.nombre}`}
            >
              <div className="absolute inset-0">
                <ImagenConRespaldo
                  src={urlImagenVisible(producto.imagen_url) ?? ""}
                  alt={producto.nombre}
                  respaldo={initials(producto.nombre) || "PM"}
                  loading={posicion === activo ? "eager" : "lazy"}
                  className="h-full w-full object-cover"
                  respaldoClassName="flex h-full w-full items-center justify-center bg-accent-soft font-display text-6xl font-semibold text-accent"
                />
              </div>

              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent"
              />

              <div className="absolute inset-x-0 bottom-0 z-10 p-4 pb-9 text-white sm:p-6">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-white backdrop-blur-sm">
                    <Sparkles aria-hidden="true" className="h-3 w-3" />
                    Destacado
                  </span>
                  {producto.etiquetas?.some((etiqueta) =>
                    etiqueta.toLowerCase().includes("vendido"),
                  ) ? (
                    <span className="rounded-full bg-amber px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-ink">
                      Más vendido
                    </span>
                  ) : null}
                  {producto.precio_oferta != null &&
                  producto.precio_oferta > 0 &&
                  producto.precio_oferta < producto.precio_venta ? (
                    <span className="rounded-full bg-danger px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-white">
                      Oferta
                    </span>
                  ) : null}
                </div>

                <h2 className="max-w-[90%] truncate font-display text-2xl font-semibold leading-tight sm:text-3xl">
                  {producto.nombre}
                </h2>
                <p className="mt-1 flex flex-wrap items-baseline gap-2 text-white/90">
                  {producto.precio_oferta != null &&
                  producto.precio_oferta > 0 &&
                  producto.precio_oferta < producto.precio_venta ? (
                    <>
                      <span className="text-sm line-through text-white/60">
                        {precioCatalogo(producto.precio_venta)}
                      </span>
                      <span className="amount text-xl font-bold text-white">
                        {precioCatalogo(producto.precio_oferta)}
                      </span>
                    </>
                  ) : (
                    <span className="amount text-xl font-bold text-white">
                      {precioCatalogo(producto.precio_venta)}
                    </span>
                  )}
                  <span className="text-xs text-white/70">Ver ficha →</span>
                </p>
              </div>
            </Link>
          ))}
        </div>

        {total > 1 ? (
          <>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-center justify-center gap-2 p-4 sm:hidden">
              {destacados.map((producto, posicion) => (
                <span
                  key={producto.id}
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 rounded-full transition-all",
                    posicion === activo
                      ? "w-5 bg-white"
                      : "w-1.5 bg-white/40",
                  )}
                />
              ))}
            </div>

            <div className="absolute right-3 top-3 z-20 flex gap-1.5 sm:right-4 sm:top-4">
              <button
                type="button"
                onClick={() => irA(activo - 1)}
                aria-label="Producto anterior"
                className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/25 text-white backdrop-blur-sm transition hover:bg-black/40"
              >
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => irA(activo + 1)}
                aria-label="Producto siguiente"
                className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/25 text-white backdrop-blur-sm transition hover:bg-black/40"
              >
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>

            <div className="absolute left-3 top-3 z-20 hidden items-center gap-1.5 sm:left-4 sm:top-4 sm:flex">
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
                      ? "w-5 bg-white"
                      : "w-1.5 bg-white/40 hover:bg-white/70",
                  )}
                />
              ))}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
