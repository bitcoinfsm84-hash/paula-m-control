import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import {
  etiquetaDisponibilidad,
  precioCatalogo,
  preciosProducto,
  textoCuotas,
  urlProducto,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import { ImagenProducto } from "./imagen-producto";

export interface TarjetaProductoProps {
  negocio: NegocioCatalogo;
  producto: ProductoCatalogo;
  /** Nombre de quien recomendó (llega por `?ref=` y se propaga a la ficha). */
  referido?: string | null;
}

/**
 * Ficha de la vidriera estilo Instagram: foto 4:5, nombre a una línea y precio.
 *
 * La imagen y el nombre son UN solo link a la ficha (sin links anidados). El
 * aviso de stock aparece solo con 1 o 2 unidades, en tono danger/terracota; los
 * productos sin stock no llegan acá (la RPC y la grilla los descartan).
 */
export function TarjetaProducto({
  negocio,
  producto,
  referido,
}: TarjetaProductoProps) {
  const disponibilidad = etiquetaDisponibilidad(producto.stock_actual);
  const codigo = producto.codigo?.trim();
  const etiquetas = producto.etiquetas ?? [];
  // Fase 41: una sola regla para los dos precios (contado con oferta + cuotas).
  const { oferta } = preciosProducto(producto);
  const cuotas = textoCuotas(producto.precio_cuotas);

  if (process.env.NODE_ENV !== "production") {
    console.debug("[catalogo] producto", {
      nombre: producto.nombre,
      etiquetas,
      precio_oferta: producto.precio_oferta,
    });
  }

  const badges = [
    etiquetas.includes("nuevo") && {
      label: "¡NUEVO!",
      className: "bg-accent text-surface",
    },
    oferta && {
      label: "¡OFERTA!",
      className: "bg-danger text-surface",
    },
    etiquetas.includes("temporada") && {
      label: "NUEVA TEMPORADA",
      className: "bg-[#1E4E79] text-white",
    },
    etiquetas.includes("mas_vendido") && {
      label: "🔥 MÁS VENDIDO",
      className: "bg-amber text-ink",
    },
  ].filter(Boolean) as Array<{ label: string; className: string }>;

  return (
    <article className="catalogo-card group flex h-full flex-col overflow-hidden rounded-xl border border-line shadow-sm transition-[transform,box-shadow] duration-300 ease-paper hover:-translate-y-1 hover:shadow-md">
      <div className="relative">
        <Link
          href={urlProducto(negocio.slug, producto.slug ?? producto.id, referido)}
          className="focus-ring block overflow-hidden"
        >
          <ImagenProducto producto={producto} alt="" className="rounded-none" />
        </Link>
        {badges.length > 0 ? (
          <div className="pointer-events-none absolute left-2 top-2 z-10 flex max-w-[calc(100%-1rem)] flex-col items-start gap-1">
            {badges.map((badge) => (
              <span
                key={badge.label}
                className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wide shadow-sm ${badge.className}`}
              >
                {badge.label}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col p-3 pt-2.5 sm:p-4 sm:pt-3">
        <Link
          href={urlProducto(negocio.slug, producto.slug ?? producto.id, referido)}
          className="focus-ring"
        >
          <h3 className="truncate font-display text-[1rem] font-semibold leading-snug text-ink group-hover:underline group-hover:underline-offset-4">
            {producto.nombre}
          </h3>
        </Link>

        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          {oferta ? (
            <span className="flex flex-wrap items-baseline gap-2">
              <span className="text-sm text-ink-3 line-through">
                {precioCatalogo(producto.precio_venta)}
              </span>
              <span className="amount text-[1.35rem] font-bold leading-none text-danger sm:text-[1.45rem]">
                {precioCatalogo(oferta)}
              </span>
            </span>
          ) : (
            <span className="amount text-[1.35rem] font-bold leading-none text-ink sm:text-[1.45rem]">
              {precioCatalogo(producto.precio_venta)}
            </span>
          )}
          {disponibilidad ? (
            <Badge tone="danger" className="shrink-0 text-[0.65rem]">
              {disponibilidad}
            </Badge>
          ) : null}
        </div>

        {cuotas ? (
          <p className="mt-1 text-[0.72rem] font-medium leading-snug text-ink-2">
            {cuotas}
          </p>
        ) : null}

        {producto.variantes && producto.variantes.length > 0 ? (
          <p className="mt-1.5 truncate text-[0.7rem] text-ink-2">
            {producto.variantes.length}{" "}
            {producto.variantes.length === 1 ? "color" : "colores"} disponibles
          </p>
        ) : null}

        {codigo ? (
          <p className="mt-1 truncate text-[0.7rem] text-ink-2">
            Código:{" "}
            <span className="font-mono text-ink">{codigo}</span>
          </p>
        ) : null}
      </div>
    </article>
  );
}
