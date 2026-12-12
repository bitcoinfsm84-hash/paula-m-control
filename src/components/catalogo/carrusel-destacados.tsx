"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Heart } from "lucide-react";

import {
  urlProducto,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  anteriorDestacado,
  destacadosDe,
  etiquetaDestacado,
  siguienteDestacado,
} from "./carrusel";
import { urlImagenVisible } from "./helpers";
import { useVisible } from "@/hooks/useVisible";
import { ImagenConRespaldo } from "./imagen-con-respaldo";

/**
 * Cuadro compacto de destacados.
 *
 * - Con promo activa: un producto a la izquierda.
 * - Sin promo: dos productos lado a lado en el ancho completo del bloque.
 * Etiqueta, foto completa y título; nunca precio, cuotas ni CTA redundante.
 */
export function CarruselDestacados({
  negocio,
  productos,
  referido,
  cantidadVisible = 1,
  esFavorito,
  onFavorito,
  onActivoChange,
}: {
  negocio: NegocioCatalogo;
  productos: ProductoCatalogo[];
  referido?: string | null;
  /** 2 cuando no hay promo activa; 1 cuando la promo ocupa la otra mitad. */
  cantidadVisible?: number;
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
  const [reducirMovimiento, setReducirMovimiento] = useState(false);
  const contenedorRef = useRef<HTMLElement | null>(null);
  const visible = useVisible(contenedorRef);

  const total = destacados.length;
  const cantidad = Math.min(
    2,
    Math.max(1, Math.trunc(Number.isFinite(cantidadVisible) ? cantidadVisible : 1)),
  );
  const indiceNormalizado = total > 0 ? ((indice % total) + total) % total : 0;
  const visibles = Array.from(
    { length: Math.min(cantidad, total) },
    (_, offset) => destacados[(indiceNormalizado + offset) % total],
  ).filter(Boolean);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const actualizar = () => setReducirMovimiento(media.matches);
    actualizar();
    media.addEventListener?.("change", actualizar);
    return () => media.removeEventListener?.("change", actualizar);
  }, []);

  useEffect(() => {
    if (total <= visibles.length || pausado || reducirMovimiento || !visible) return;
    const timer = window.setInterval(() => {
      setIndice((actual) => siguienteDestacado(actual, total));
    }, 6500);
    return () => window.clearInterval(timer);
  }, [pausado, reducirMovimiento, total, visibles.length, visible]);

  useEffect(() => {
    if (visibles[0]) onActivoChange?.(visibles[0].id);
  }, [onActivoChange, visibles[0]?.id]);

  const irA = useCallback(
    (destino: number) => {
      if (total === 0) return;
      setIndice(((destino % total) + total) % total);
    },
    [total],
  );

  if (total === 0) return null;

  return (
    <section
      ref={contenedorRef}
      aria-label="Productos destacados"
      aria-roledescription="carrusel"
      className={cn(
        "w-full overflow-hidden rounded-xl border border-line bg-surface shadow-sm",
        cantidad === 1 && "flex h-full min-h-0 flex-col",
      )}
      onPointerEnter={() => setPausado(true)}
      onPointerLeave={() => setPausado(false)}
      onPointerDown={() => setPausado(true)}
      onPointerUp={() => setPausado(false)}
      onTouchStart={() => setPausado(true)}
      onTouchEnd={() => setPausado(false)}
      onFocusCapture={() => setPausado(true)}
      onBlurCapture={() => setPausado(false)}
    >
      <div
        className={cn(
          "grid gap-2",
          visibles.length > 1 ? "grid-cols-2" : "grid-cols-1",
          cantidad === 1 && "min-h-0 flex-1",
        )}
      >
        {visibles.map((producto) => {
          if (!producto) return null;
          const etiqueta = etiquetaDestacado(producto);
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
            <article key={producto.id} className={cn("min-w-0", cantidad === 1 && "flex min-h-0 flex-1 flex-col")}>
              <div className={cn("relative m-1 mb-0", cantidad === 1 && "min-h-0 flex-1")}>
                <Link
                  href={href}
                  className={cn(
                    "marco-foto-vertical focus-ring relative block overflow-hidden rounded-2xl border border-line bg-surface",
                    cantidad === 1 ? "h-full" : "aspect-[4/5]",
                  )}
                  aria-label={`Ver ${producto.nombre}`}
                >
                  {imagen ? (
                    <ImagenConRespaldo
                      src={imagen}
                      alt={producto.nombre}
                      respaldo={initials(producto.nombre) || "PM"}
                      loading="lazy"
                      className="h-full w-full object-cover"
                      respaldoClassName="flex h-full w-full items-center justify-center font-display text-3xl font-semibold text-ink-3"
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center font-display text-3xl font-semibold text-ink-3">
                      {initials(producto.nombre) || "PM"}
                    </span>
                  )}
                </Link>

                <span className="pointer-events-none absolute left-1.5 top-1.5 z-20 max-w-[calc(100%-2.75rem)] truncate rounded-full bg-surface/90 px-2 py-1 text-[9px] font-bold uppercase tracking-[0.08em] text-ink shadow-sm">
                  {etiqueta}
                </span>

                {onFavorito ? (
                  <button
                    type="button"
                    onClick={() => {
                      onFavorito(producto);
                    }}
                    aria-pressed={favorito}
                    aria-label={
                      favorito
                        ? `Quitar ${producto.nombre} de guardados`
                        : `Guardar ${producto.nombre} para después`
                    }
                    className="focus-ring absolute right-1.5 top-1.5 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface/90 text-ink-2 shadow-sm transition hover:text-ink"
                  >
                    <Heart
                      aria-hidden="true"
                      className={
                        favorito ? "h-4 w-4 fill-danger text-danger" : "h-4 w-4"
                      }
                      strokeWidth={1.9}
                    />
                  </button>
                ) : null}
              </div>

              <Link href={href} className="focus-ring mx-2 mb-2 mt-1.5 block min-w-0 shrink-0">
                <h2 className="line-clamp-2 font-display text-sm font-semibold leading-snug text-ink">
                  {producto.nombre}
                </h2>
              </Link>
            </article>
          );
        })}
      </div>

      {total > 1 ? (
        <div className="flex shrink-0 items-center justify-between border-t border-line px-2 py-1">
          <span className="text-[10px] font-medium tabular text-ink-3">
            {indiceNormalizado + 1}/{total}
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={(evento) => {
                irA(anteriorDestacado(indiceNormalizado, total));
                evento.currentTarget.blur();
              }}
              aria-label="Destacado anterior"
              className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-2 transition hover:bg-surface-2 hover:text-ink"
            >
              <ChevronLeft aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={(evento) => {
                irA(siguienteDestacado(indiceNormalizado, total));
                evento.currentTarget.blur();
              }}
              aria-label="Destacado siguiente"
              className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-2 transition hover:bg-surface-2 hover:text-ink"
            >
              <ChevronRight aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
