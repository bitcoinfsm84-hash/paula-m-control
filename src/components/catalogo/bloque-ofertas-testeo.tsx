"use client";

import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";

import {
  precioCatalogo,
  urlProducto,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import { initials } from "@/lib/format";
import { urlImagenVisible } from "./helpers";
import { ImagenConRespaldo } from "./imagen-con-respaldo";
import { seleccionarOfertasTesteo } from "./ofertasTesteo";

/**
 * Segundo bloque de la columna izquierda: ofertas o productos para testear
 * interés antes de comprar stock. Si no hay nada, no ocupa lugar.
 */
export function BloqueOfertasTesteo({
  negocio,
  productos,
  referido,
  excluirProductoId,
  sondeoPregunta,
  onVerOfertas,
  onVerSondeo,
}: {
  negocio: NegocioCatalogo;
  productos: readonly ProductoCatalogo[];
  referido?: string | null;
  /** Producto que ya está visible en el banner de destacados. */
  excluirProductoId?: string | null;
  sondeoPregunta?: string | null;
  onVerOfertas: () => void;
  onVerSondeo: () => void;
}) {
  const seleccion = seleccionarOfertasTesteo(
    productos,
    excluirProductoId,
    2,
  );
  const items = seleccion?.items ?? [];
  const titulo = seleccion?.titulo ?? "Para probar";
  const tieneSondeo = Boolean(sondeoPregunta?.trim());

  if (items.length === 0 && !tieneSondeo) return null;

  return (
    <section
      aria-label="Ofertas y productos para probar"
      className="mt-2 w-full max-w-xl rounded-xl border border-line bg-surface p-2.5 shadow-sm"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="eyebrow text-[9px]">{titulo}</p>
          <p className="mt-0.5 text-xs text-ink-3">
            {titulo === "Ofertas"
              ? "Precios especiales por tiempo limitado."
              : "Ideas para medir interés antes de reponer."}
          </p>
        </div>
        {items.length > 0 ? (
          <button
            type="button"
            onClick={onVerOfertas}
            className="focus-ring inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-xs font-semibold text-accent hover:underline"
          >
            Ver
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {items.length > 0 ? (
        <ul className="mt-2 divide-y divide-line/60">
          {items.map((producto) => {
            const imagen =
              urlImagenVisible(producto.imagen_url) ??
              urlImagenVisible(producto.imagenes?.[0]) ??
              "";
            const precio =
              producto.precio_oferta && producto.precio_oferta > 0
                ? producto.precio_oferta
                : producto.precio_venta;

            return (
              <li key={producto.id}>
                <Link
                  href={urlProducto(
                    negocio.slug,
                    producto.slug ?? producto.id,
                    referido,
                  )}
                  className="focus-ring flex items-center gap-2 py-1"
                >
                  <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-2">
                    {imagen ? (
                      <ImagenConRespaldo
                        src={imagen}
                        alt=""
                        respaldo={initials(producto.nombre) || "PM"}
                        loading="lazy"
                        className="h-full w-full object-contain p-1"
                        respaldoClassName="flex h-full w-full items-center justify-center text-[10px] font-bold text-ink-3"
                      />
                    ) : (
                      <span className="text-[10px] font-bold text-ink-3">
                        {initials(producto.nombre) || "PM"}
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">
                      {producto.nombre}
                    </span>
                    <span className="block text-xs font-semibold text-ink-2 tabular">
                      {precioCatalogo(precio)}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}

      {tieneSondeo ? (
        <button
          type="button"
          onClick={onVerSondeo}
          className="focus-ring mt-2 flex w-full items-start gap-2 rounded-lg border border-accent/30 bg-accent-soft/40 px-2.5 py-2 text-left"
        >
          <Sparkles aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <span className="min-w-0">
            <span className="block text-xs font-semibold text-ink">
              Sondeo: {sondeoPregunta}
            </span>
            <span className="block text-[11px] text-ink-2">
              Contanos qué te interesa antes de que repongamos.
            </span>
          </span>
        </button>
      ) : null}
    </section>
  );
}
