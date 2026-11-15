"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Search, SearchX, X } from "lucide-react";

import {
  categoriasCatalogo,
  filtrarCatalogo,
  productosVisibles,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import { Sheet } from "@/components/ui/sheet";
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
  const [categoriasAbiertas, setCategoriasAbiertas] = useState(false);

  const filtrados = useMemo(
    () => filtrarCatalogo(visibles, busqueda, categoria),
    [visibles, busqueda, categoria],
  );

  const MAX_CATEGORIAS_VISIBLES = 7;
  const categoriasBase =
    categorias.length > MAX_CATEGORIAS_VISIBLES
      ? categorias.slice(0, MAX_CATEGORIAS_VISIBLES)
      : categorias;
  const categoriasMostradas =
    categoria && !categoriasBase.includes(categoria)
      ? [...categoriasBase, categoria]
      : categoriasBase;

  const limpiarFiltros = () => {
    setBusqueda("");
    setCategoria(null);
  };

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

      <div className="sticky top-[env(safe-area-inset-top)] z-20 -mx-3 mt-4 space-y-3 border-b border-line/70 bg-paper/95 px-4 pb-3 pt-3 backdrop-blur-md sm:-mx-4 sm:px-4">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-3"
          />
          <input
            type="search"
            value={busqueda}
            onChange={(evento) => setBusqueda(evento.target.value)}
            placeholder="Buscar por nombre, SKU o categoría..."
            aria-label="Buscar productos por nombre, SKU o categoría"
            className="focus-ring min-h-[48px] w-full rounded-full border border-line bg-surface py-3 pl-11 pr-12 text-[15px] text-ink shadow-sm placeholder:text-ink-3"
          />
          {busqueda ? (
            <button
              type="button"
              onClick={() => setBusqueda("")}
              aria-label="Limpiar búsqueda"
              className="focus-ring absolute right-0.5 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-ink-3 transition hover:bg-surface-2 hover:text-ink"
            >
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          ) : null}
        </div>

        <div
          className="flex min-h-[20px] items-center justify-between gap-2 px-1"
          aria-live="polite"
        >
          <p className="text-xs text-ink-3">
            Mostrando <span className="font-medium text-ink-2">{filtrados.length}</span> de{" "}
            {visibles.length}
          </p>
          {categoria ? (
            <button
              type="button"
              onClick={() => setCategoria(null)}
              className="focus-ring rounded-full px-2 py-1 text-xs font-medium text-accent hover:underline"
            >
              Quitar filtro
            </button>
          ) : null}
        </div>
      </div>

      {categorias.length > 0 ? (
        <div className="mt-3">
          <div
            role="group"
            aria-label="Filtrar por categoría"
            className="flex flex-wrap items-center gap-2"
          >
            <BotonFiltro
              activo={categoria === null}
              onClick={() => setCategoria(null)}
            >
              Todas
            </BotonFiltro>
            {categoriasMostradas.map((nombre) => (
              <BotonFiltro
                key={nombre}
                activo={categoria === nombre}
                onClick={() => setCategoria(nombre)}
              >
                {nombre}
              </BotonFiltro>
            ))}
            {categorias.length > MAX_CATEGORIAS_VISIBLES ? (
              <button
                type="button"
                onClick={() => setCategoriasAbiertas(true)}
                className="focus-ring inline-flex min-h-[44px] shrink-0 items-center rounded-full border border-dashed border-line px-4 text-sm font-medium text-ink-2 transition hover:border-ink-3 hover:text-ink"
              >
                Ver todas ({categorias.length})
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <Sheet
        open={categoriasAbiertas}
        onClose={() => setCategoriasAbiertas(false)}
        title="Categorías"
        description="Filtrá la vidriera por categoría."
      >
        <div className="flex flex-wrap gap-2">
          <BotonFiltro
            activo={categoria === null}
            onClick={() => {
              setCategoria(null);
              setCategoriasAbiertas(false);
            }}
          >
            Todas
          </BotonFiltro>
          {categorias.map((nombre) => (
            <BotonFiltro
              key={nombre}
              activo={categoria === nombre}
              onClick={() => {
                setCategoria(nombre);
                setCategoriasAbiertas(false);
              }}
            >
              {nombre}
            </BotonFiltro>
          ))}
        </div>
      </Sheet>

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
        <div className="mt-6 flex flex-col items-center rounded-xl border border-line bg-surface px-6 py-10 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-accent">
            <SearchX aria-hidden="true" className="h-7 w-7" strokeWidth={1.7} />
          </span>
          <h3 className="mt-4 font-display text-xl text-ink">
            No encontramos nada con esa búsqueda
          </h3>
          <p className="mt-1 max-w-xs text-sm text-ink-2">
            Probá con otra palabra o quitá el filtro de categoría.
          </p>
          <button
            type="button"
            onClick={limpiarFiltros}
            className="focus-ring mt-5 inline-flex min-h-[44px] items-center justify-center rounded-md bg-ink px-5 text-sm font-semibold text-paper transition hover:bg-ink-2"
          >
            Limpiar búsqueda
          </button>
        </div>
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
