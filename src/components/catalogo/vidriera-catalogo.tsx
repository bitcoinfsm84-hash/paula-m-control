"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, SearchX, X } from "lucide-react";

import {
  categoriasCatalogo,
  filtrarCatalogo,
  productosVisibles,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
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
  const [filtroRapido, setFiltroRapido] = useState<
    "novedades" | "ofertas" | "temporada" | null
  >(null);
  const [busqueda, setBusqueda] = useState("");
  const [menuCategorias, setMenuCategorias] = useState(false);
  const menuCategoriasRef = useRef<HTMLDivElement>(null);

  const filtrados = useMemo(() => {
    const base = filtrarCatalogo(visibles, busqueda, categoria);
    if (!filtroRapido) return base;
    return base.filter((producto) => {
      if (filtroRapido === "novedades") {
        return (producto.etiquetas ?? []).includes("nuevo");
      }
      if (filtroRapido === "temporada") {
        return (producto.etiquetas ?? []).includes("temporada");
      }
      return (
        producto.precio_oferta != null &&
        producto.precio_oferta > 0 &&
        producto.precio_oferta < producto.precio_venta
      );
    });
  }, [visibles, busqueda, categoria, filtroRapido]);

  useEffect(() => {
    if (!menuCategorias) return;

    const alTocarFuera = (evento: MouseEvent) => {
      if (
        menuCategoriasRef.current &&
        !menuCategoriasRef.current.contains(evento.target as Node)
      ) {
        setMenuCategorias(false);
      }
    };
    const alPresionarEscape = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") setMenuCategorias(false);
    };

    document.addEventListener("mousedown", alTocarFuera);
    document.addEventListener("keydown", alPresionarEscape);
    return () => {
      document.removeEventListener("mousedown", alTocarFuera);
      document.removeEventListener("keydown", alPresionarEscape);
    };
  }, [menuCategorias]);

  const limpiarFiltros = () => {
    setBusqueda("");
    setCategoria(null);
    setFiltroRapido(null);
  };

  return (
    <section aria-labelledby="vidriera" className="mt-6 sm:mt-8">
      <div className="flex items-baseline justify-between gap-4 border-b border-line pb-2">
        <h2 id="vidriera" className="eyebrow">
          Vidriera
        </h2>
        <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-2">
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
            maxLength={80}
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

      <div
        ref={menuCategoriasRef}
        className="relative z-30 mt-3 w-full sm:max-w-xs"
      >
        <button
          type="button"
          onClick={() => setMenuCategorias((abierto) => !abierto)}
          aria-haspopup="listbox"
          aria-expanded={menuCategorias}
          aria-controls="menu-categorias"
          className="focus-ring flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 text-left text-sm font-medium text-ink shadow-sm transition-colors hover:border-line-strong"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="eyebrow shrink-0 text-[9px]">Categoría</span>
            <span className="truncate">{categoria ?? "Todas las categorías"}</span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`h-4 w-4 shrink-0 text-ink-2 transition-transform ${
              menuCategorias ? "rotate-180" : ""
            }`}
          />
        </button>

        {menuCategorias ? (
          <div
            id="menu-categorias"
            role="listbox"
            aria-label="Todas las categorías"
            className="absolute left-0 right-0 top-[calc(100%+0.4rem)] z-40 max-h-72 overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-sheet"
          >
            <button
              type="button"
              role="option"
              aria-selected={categoria === null}
              onClick={() => {
                setCategoria(null);
                setMenuCategorias(false);
              }}
              className="focus-ring flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-sm text-ink transition-colors hover:bg-surface-2"
            >
              Todas las categorías
              {categoria === null ? (
                <Check aria-hidden="true" className="h-4 w-4 text-accent" />
              ) : null}
            </button>

            {categorias.map((nombre) => (
              <button
                key={nombre}
                type="button"
                role="option"
                aria-selected={categoria === nombre}
                onClick={() => {
                  setCategoria(nombre);
                  setMenuCategorias(false);
                }}
                className="focus-ring flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-sm text-ink transition-colors hover:bg-surface-2"
              >
                <span className="truncate">{nombre}</span>
                {categoria === nombre ? (
                  <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-accent" />
                ) : null}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filtros rápidos">
        {(
          [
            ["novedades", "Novedades"],
            ["ofertas", "Ofertas"],
            ["temporada", "Nueva Temporada"],
          ] as const
        ).map(([valor, label]) => {
          const activo = filtroRapido === valor;
          return (
            <button
              key={valor}
              type="button"
              aria-pressed={activo}
              onClick={() =>
                setFiltroRapido((actual) => (actual === valor ? null : valor))
              }
              className={
                activo
                  ? "focus-ring rounded-full border border-accent bg-accent-soft px-3 py-2 text-sm font-semibold text-accent"
                  : "focus-ring rounded-full border border-line bg-surface px-3 py-2 text-sm font-medium text-ink-2 hover:border-line-strong"
              }
            >
              {label}
            </button>
          );
        })}
      </div>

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
