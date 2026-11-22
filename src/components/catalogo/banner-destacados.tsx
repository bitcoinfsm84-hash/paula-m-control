"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Heart, Plus, ShoppingBag } from "lucide-react";

import {
  precioCatalogo,
  preciosProducto,
  urlProducto,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import { initials } from "@/lib/format";
import { destacadosDe } from "./carrusel";
import { urlImagenVisible } from "./helpers";
import { ImagenConRespaldo } from "./imagen-con-respaldo";

/**
 * Banner de destacados, arriba a la izquierda.
 *
 * Reemplaza al carrusel horizontal: un solo producto por vez, con nombre,
 * precio, stock y acción. Rota solo si el usuario no pidió menos movimiento.
 */
export function BannerDestacados({
  negocio,
  productos,
  referido,
  onAgregar,
  cantidadEnCarrito,
  esFavorito,
  onFavorito,
}: {
  negocio: NegocioCatalogo;
  productos: ProductoCatalogo[];
  referido?: string | null;
  onAgregar?: (producto: ProductoCatalogo) => void;
  cantidadEnCarrito?: (producto: ProductoCatalogo) => number;
  esFavorito?: (producto: ProductoCatalogo) => boolean;
  onFavorito?: (producto: ProductoCatalogo) => void;
}) {
  const destacados = useMemo(
    () => destacadosDe(productos, Math.max(1, productos.length)),
    [productos],
  );
  const [indice, setIndice] = useState(0);
  const [pausado, setPausado] = useState(false);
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

  const irA = useCallback(
    (destino: number) => {
      if (total === 0) return;
      setIndice((destino + total) % total);
    },
    [total],
  );

  useEffect(() => {
    if (total <= 1 || pausado || reducirMovimiento) return;
    const timer = window.setInterval(() => {
      setIndice((actual) => (actual + 1) % total);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [pausado, reducirMovimiento, total]);

  if (!producto) return null;

  const { oferta, resumenCuotas } = preciosProducto(producto);
  const imagen =
    urlImagenVisible(producto.imagen_url) ??
    urlImagenVisible(producto.imagenes?.[0]) ??
    "";
  const favorito = esFavorito?.(producto) ?? false;
  const enConsulta = cantidadEnCarrito?.(producto) ?? 0;

  return (
    <section
      aria-label="Producto destacado"
      className="mt-3 w-full max-w-xl"
      onPointerEnter={() => setPausado(true)}
      onPointerLeave={() => setPausado(false)}
      onFocusCapture={() => setPausado(true)}
      onBlurCapture={() => setPausado(false)}
    >
      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
        <div className="flex gap-2.5 p-2.5 sm:gap-3 sm:p-3">
          <Link
            href={urlProducto(
              negocio.slug,
              producto.slug ?? producto.id,
              referido,
            )}
            className="focus-ring relative block aspect-square w-24 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-2 sm:w-36"
            aria-label={`Ver ${producto.nombre}`}
          >
            {imagen ? (
              <ImagenConRespaldo
                src={imagen}
                alt={producto.nombre}
                respaldo={initials(producto.nombre) || "PM"}
                loading="lazy"
                className="h-full w-full object-contain p-2"
                respaldoClassName="flex h-full w-full items-center justify-center font-display text-3xl font-semibold text-ink-3"
              />
            ) : (
              <span className="flex h-full w-full items-center justify-center font-display text-3xl font-semibold text-ink-3">
                {initials(producto.nombre) || "PM"}
              </span>
            )}
          </Link>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-start justify-between gap-1">
              <p className="eyebrow text-[9px]">Destacado</p>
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
                  className="focus-ring -mr-1 -mt-1 inline-flex h-10 w-10 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"
                >
                  <Heart
                    aria-hidden="true"
                    className={favorito ? "h-4 w-4 fill-danger text-danger" : "h-4 w-4"}
                    strokeWidth={1.9}
                  />
                </button>
              ) : null}
            </div>

            <Link
              href={urlProducto(
                negocio.slug,
                producto.slug ?? producto.id,
                referido,
              )}
              className="focus-ring min-w-0"
            >
              <h2 className="line-clamp-2 font-display text-base font-semibold leading-snug text-ink sm:text-lg">
                {producto.nombre}
              </h2>
            </Link>

            <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
              {oferta ? (
                <>
                  <span className="text-xs text-ink-3 line-through">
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
              <p className="mt-0.5 text-[11px] leading-tight text-ink-2">
                En cuotas: {resumenCuotas}
              </p>
            ) : null}

            <div className="mt-auto flex items-center gap-2 pt-2">
              {onAgregar ? (
                <button
                  type="button"
                  onClick={() => onAgregar(producto)}
                  className="focus-ring inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-xs font-semibold text-ink transition hover:border-line-strong hover:bg-surface-2 sm:flex-none"
                >
                  {enConsulta > 0 ? (
                    <>
                      <ShoppingBag aria-hidden="true" className="h-4 w-4" strokeWidth={1.9} />
                      En la consulta · {enConsulta}
                    </>
                  ) : (
                    <>
                      <Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                      Agregar
                    </>
                  )}
                </button>
              ) : null}
              <Link
                href={urlProducto(
                  negocio.slug,
                  producto.slug ?? producto.id,
                  referido,
                )}
                className="focus-ring rounded-md px-1.5 py-1 text-xs font-semibold text-accent hover:underline"
              >
                Ver
              </Link>
            </div>
          </div>
        </div>

        {total > 1 ? (
          <div className="flex items-center justify-between border-t border-line px-2 py-1.5">
            <div className="flex items-center gap-0.5">
              {destacados.map((fila, posicion) => (
                <button
                  key={fila.id}
                  type="button"
                  onClick={() => irA(posicion)}
                  aria-label={`Ver destacado ${posicion + 1}`}
                  aria-current={posicion === activo}
                  className="inline-flex h-9 w-6 items-center justify-center"
                >
                  <span
                    className={
                      posicion === activo
                        ? "block h-1.5 w-4 rounded-full bg-ink"
                        : "block h-1.5 w-1.5 rounded-full bg-line-strong"
                    }
                  />
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => irA(activo - 1)}
                aria-label="Destacado anterior"
                className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"
              >
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => irA(activo + 1)}
                aria-label="Destacado siguiente"
                className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"
              >
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
