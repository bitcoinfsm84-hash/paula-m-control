import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import {
  etiquetaDisponibilidad,
  precioCatalogo,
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

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-md transition-[transform,box-shadow] duration-300 ease-paper hover:-translate-y-1 hover:shadow-xl dark:bg-surface">
      <Link
        href={urlProducto(negocio.slug, producto.slug ?? producto.id, referido)}
        className="focus-ring block overflow-hidden"
      >
        <ImagenProducto producto={producto} alt="" className="rounded-none" />
      </Link>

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
          <span className="amount text-[1.35rem] font-bold leading-none text-ink sm:text-[1.45rem]">
            {precioCatalogo(producto.precio_venta)}
          </span>
          {disponibilidad ? (
            <Badge tone="danger" className="shrink-0 text-[0.65rem]">
              {disponibilidad}
            </Badge>
          ) : null}
        </div>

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
