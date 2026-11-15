"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Search, X } from "lucide-react";

import {
  categoriasCatalogo,
  filtrarCatalogo,
  productosVisibles,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import { cn } from "@/lib/utils";
import { TarjetaProducto } from "./tarjeta-producto";

export interface VidrieraCatalogoProps {
  negocio: NegocioCatalogo;
  productos: ProductoCatalogo[];
  /** `?ref=` de la URL: se propaga a cada ficha para la atribución. */
  referido?: string | null;
}

/**
 * Vidriera con filtros por categoría (Fase 7).
 *
 * Es el único bloque interactivo del catálogo: filtra en memoria, sin recargar
 * ni volver a pedir la RPC. La grilla es 2 columnas en celular (tipo Instagram),
 * 3 en tablet y 4 en escritorio. Los productos sin stock se descartan acá
 * además de la RPC, para que nunca quede una tarjeta vacía.
 */
export function VidrieraCatalogo({
  negocio,
  productos,
  referido,
}: VidrieraCatalogoProps) {
  const visibles = useMemo(() => productosVisibles(productos), [productos]);
  const categorias = useMemo(() => categoriasCatalogo(visibles), [visibles]);
  const [categoria, setCategoria] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState("");

  const filtrados = useMemo(
    () => filtrarCatalogo(visibles, busqueda, categoria),
    [visibles, busqueda, categoria],
  );

  return (
    <section aria-labelledby="vidriera" className="mt-6 sm:mt-8">
      <div className="flex items-baseline justify-between gap-4 border-b border-line pb-2">
        <h2 id="vidriera" className="eyebrow">
          Vidriera
        </h2>
        <p className="text-xs text-ink-3">
          {visibles.length === 1 ? "1 producto" : `${visibles.length} productos`}
        </p>
      </div>

      <div className="mt-4 space-y-3">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
          />
          <input
            type="search"
            value={busqueda}
            onChange={(evento) => setBusqueda(evento.target.value)}
            placeholder="Buscar por nombre, SKU o categoría"
            aria-label="Buscar productos por nombre, SKU o categoría"
            className="focus-ring min-h-[44px] w-full rounded-full border border-line bg-surface py-2.5 pl-10 pr-10 text-sm text-ink placeholder:text-ink-3"
          />
          {busqueda ? (
            <button
              type="button"
              onClick={() => setBusqueda("")}
              aria-label="Limpiar búsqueda"
              className="focus-ring absolute right-2 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {categorias.length > 0 ? (
          <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div
              role="group"
              aria-label="Filtrar por categoría"
              className="flex w-max items-center gap-2"
            >
              <BotonFiltro
                activo={categoria === null}
                onClick={() => setCategoria(null)}
              >
                Todas
              </BotonFiltro>
              {categorias.map((nombre) => (
                <BotonFiltro
                  key={nombre}
                  activo={categoria === nombre}
                  onClick={() => setCategoria(nombre)}
                >
                  {nombre}
                </BotonFiltro>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <p className="sr-only" aria-live="polite">
        {filtrados.length === 1
          ? "1 producto encontrado"
          : `${filtrados.length} productos encontrados`}
      </p>

      <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-7 sm:mt-6 md:grid-cols-3 md:gap-x-4 md:gap-y-9 xl:grid-cols-4">
        {filtrados.map((producto) => (
          <li key={producto.id} className="min-w-0">
            <TarjetaProducto
              negocio={negocio}
              producto={producto}
              referido={referido}
            />
          </li>
        ))}
      </ul>

      {filtrados.length === 0 ? (
        <p className="mt-6 rounded-md border border-line bg-surface px-4 py-6 text-center text-sm text-ink-2">
          No encontramos productos con esa búsqueda.
        </p>
      ) : null}
    </section>
  );
}

function BotonFiltro({
  activo,
  onClick,
  children,
}: {
  activo: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={cn(
        "focus-ring inline-flex min-h-[44px] shrink-0 items-center rounded-full border px-4 text-sm font-medium transition-colors duration-[var(--dur)] ease-paper",
        activo
          ? "border-ink bg-ink text-paper"
          : "border-line bg-surface text-ink-2 hover:border-ink-3 hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
