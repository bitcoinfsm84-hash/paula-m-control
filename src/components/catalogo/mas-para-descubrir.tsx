"use client";

import Link from "next/link";
import { ArrowRight, Gift, Sparkles } from "lucide-react";

import { TarjetaProducto } from "@/components/catalogo/tarjeta-producto";
import { formatDateShort } from "@/lib/format";
import {
  urlOcasionCatalogo,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import type { OcasionEstacional } from "@/lib/calendarioEstacional";

function Grilla({
  negocio,
  productos,
  referido,
  onAgregar,
  onRestar,
  onQuitar,
  cantidadEnCarrito,
  favoritos,
  onFavorito,
}: {
  negocio: NegocioCatalogo;
  productos: ProductoCatalogo[];
  referido?: string | null;
  onAgregar: (producto: ProductoCatalogo) => void;
  onRestar: (producto: ProductoCatalogo) => void;
  onQuitar: (producto: ProductoCatalogo) => void;
  cantidadEnCarrito: (producto: ProductoCatalogo) => number;
  favoritos: string[];
  onFavorito: (producto: ProductoCatalogo) => void;
}) {
  return (
    <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-4">
      {productos.map((fila) => (
        <li key={fila.id} className="min-w-0">
          <TarjetaProducto
            negocio={negocio}
            producto={fila}
            referido={referido}
            onAgregar={onAgregar}
            onRestar={onRestar}
            onQuitar={onQuitar}
            cantidadEnCarrito={cantidadEnCarrito(fila)}
            favorito={favoritos.includes(fila.id)}
            onFavorito={onFavorito}
          />
        </li>
      ))}
    </ul>
  );
}

/**
 * Bloques de descubrimiento debajo de la ficha. Se mantienen acotados y sólo
 * aparecen si hay productos reales; no tapan la compra/consulta.
 */
export function MasParaDescubrir({
  negocio,
  relacionados,
  ideasRegalo,
  ocasion,
  ocasionProductos,
  referido,
  onAgregar,
  onRestar,
  onQuitar,
  cantidadEnCarrito,
  favoritos,
  onFavorito,
}: {
  negocio: NegocioCatalogo;
  relacionados: ProductoCatalogo[];
  ideasRegalo: ProductoCatalogo[];
  ocasion: OcasionEstacional | null;
  ocasionProductos: ProductoCatalogo[];
  referido?: string | null;
  onAgregar: (producto: ProductoCatalogo) => void;
  onRestar: (producto: ProductoCatalogo) => void;
  onQuitar: (producto: ProductoCatalogo) => void;
  cantidadEnCarrito: (producto: ProductoCatalogo) => number;
  favoritos: string[];
  onFavorito: (producto: ProductoCatalogo) => void;
}) {
  const props = {
    negocio,
    referido,
    onAgregar,
    onRestar,
    onQuitar,
    cantidadEnCarrito,
    favoritos,
    onFavorito,
  };

  return (
    <>
      {relacionados.length > 0 ? (
        <section className="mt-10 border-t border-line pt-6">
          <h2 className="eyebrow">También te puede interesar</h2>
          <Grilla {...props} productos={relacionados} />
        </section>
      ) : null}

      {ocasion && ocasionProductos.length > 0 ? (
        <section className="mt-8 rounded-xl border border-accent/30 bg-accent-soft/30 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2.5">
              <Sparkles
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-accent"
              />
              <div>
                <p className="eyebrow text-[9px]">Idea para regalar</p>
                <h2 className="mt-0.5 font-display text-lg font-semibold text-ink">
                  {ocasion.etiqueta}
                </h2>
                <p className="mt-0.5 text-xs text-ink-2">
                  {ocasion.diasRestantes === 0
                    ? "Es hoy."
                    : `Faltan ${ocasion.diasRestantes} día${
                        ocasion.diasRestantes === 1 ? "" : "s"
                      }.`}{" "}
                  {formatDateShort(ocasion.fecha)} · opciones reales de este
                  catálogo.
                </p>
              </div>
            </div>
            <Link
              href={urlOcasionCatalogo(negocio.slug, ocasion.id, referido)}
              className="focus-ring inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full border border-accent/40 px-2.5 text-xs font-semibold text-accent hover:bg-accent-soft/50"
            >
              Ver todos
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
          </div>
          <Grilla {...props} productos={ocasionProductos} />
        </section>
      ) : null}

      {ideasRegalo.length > 0 ? (
        <section className="mt-8 border-t border-line pt-6">
          <div className="flex items-center gap-2">
            <Gift aria-hidden="true" className="h-4 w-4 text-accent" />
            <h2 className="eyebrow">Más ideas para regalar</h2>
          </div>
          <Grilla {...props} productos={ideasRegalo} />
        </section>
      ) : null}
    </>
  );
}
