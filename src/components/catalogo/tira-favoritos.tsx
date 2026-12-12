import Link from "next/link";
import { Heart } from "lucide-react";

import {
  precioCatalogo,
  preciosProducto,
  urlProducto,
  type NegocioCatalogo,
} from "@/lib/catalogo";
import type { ProductoFavorito } from "@/lib/favoritosNube";
import { ImagenProducto } from "./imagen-producto";

/**
 * Fase 60: segunda tira, compacta, con lo más guardado por el público.
 *
 * No se renderiza si hay menos de 2 productos (la RPC ya filtra por umbral,
 * stock, activo y ocultos). Cada tarjeta muestra el corazón con el total.
 */
export function TiraFavoritos({
  negocio,
  productos,
  referido,
}: {
  negocio: NegocioCatalogo;
  productos: ProductoFavorito[];
  referido?: string | null;
}) {
  if (productos.length < 2) return null;

  return (
    <section
      aria-label="Lo más guardado"
      className="-mx-3 mt-5 sm:-mx-4 sm:mt-6 lg:mx-0"
    >
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="eyebrow">Lo más guardado</h2>
          <p className="mt-1 text-sm text-ink-2">
            Lo que el público guarda para volver.
          </p>
        </div>
        <span className="hidden text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3 sm:block">
          Deslizá para ver más
        </span>
      </div>

      <ul className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {productos.map(({ producto, favoritos }) => {
          const { contadoVigente, resumenCuotas } = preciosProducto(
            producto,
            negocio.moneda,
          );
          return (
            <li key={producto.id} className="w-[150px] shrink-0 sm:w-[170px]">
              <Link
                href={urlProducto(
                  negocio.slug,
                  producto.slug ?? producto.id,
                  referido,
                )}
                className="focus-ring group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="relative overflow-hidden">
                  <ImagenProducto
                    producto={producto}
                    className="aspect-square"
                    alt={producto.nombre}
                  />
                  <span className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-surface/90 px-1.5 py-0.5 text-[10px] font-bold text-danger shadow-sm">
                    <Heart
                      aria-hidden="true"
                      className="h-3 w-3 fill-danger text-danger"
                    />
                    {favoritos}
                  </span>
                </div>
                <div className="flex flex-1 flex-col gap-1 p-2.5">
                  <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-ink group-hover:underline group-hover:underline-offset-4">
                    {producto.nombre}
                  </p>
                  <p className="amount mt-auto text-base font-bold text-ink">
                    {precioCatalogo(contadoVigente, negocio.moneda)}
                  </p>
                  {resumenCuotas ? (
                    <p className="text-[10px] leading-tight text-ink-3">
                      En cuotas:{" "}
                      <span className="whitespace-nowrap tabular-nums">
                        {resumenCuotas}
                      </span>
                    </p>
                  ) : null}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
