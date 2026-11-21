"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Heart, Layers, Package, Search, SearchX, ShoppingBag, Sparkles, X } from "lucide-react";

import {
  categoriasCatalogo,
  filtrarCatalogo,
  filtrarPorPromocion,
  productosVisibles,
  urlProducto,
  type FiltroPromocion,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import { formatMoney } from "@/lib/format";
import {
  alternarFavorito,
  guardarFavoritos,
  leerFavoritos,
} from "./carrito";
import { CarritoConsulta } from "./carrito-consulta";
import { useCarritoCatalogo } from "./useCarritoCatalogo";
import { InteresesComprador } from "./intereses-comprador";
import { filtrarPorIntereses, leerIntereses } from "./intereses";
import { conteosPorFiltro, textoVacioFiltro } from "./filtros";
import { SugerenciaDiscreta } from "./sugerencia-discreta";
import { sugerenciasDe } from "./sugerencias";
import { ComboPublicoModal } from "./combo-publico";
import { SondeoDemanda } from "./sondeo-demanda";
import { TiraFavoritos } from "./tira-favoritos";
import type { SondeoPublico } from "@/lib/sondeos";
import { registrarFavoritoPublico, favoritoYaContadoEnEsteDispositivo } from "@/lib/favoritosNube";
import { contarFavoritos } from "@/lib/favoritosContador";
import { registrarBusquedaPublica } from "@/lib/radarNube";
import type { ProductoFavorito } from "@/lib/favoritosNube";
import { lineasDesdeCombo, totalCombo, type ComboCatalogo } from "@/lib/combos";
import { TarjetaProducto } from "./tarjeta-producto";
import { CarruselDestacados } from "./CarruselDestacados";

export interface VidrieraCatalogoProps {
  negocio: NegocioCatalogo;
  productos: ProductoCatalogo[];
  /** `?ref=` de la URL: se propaga a cada ficha para la atribución. */
  referido?: string | null;
  /** Teléfono de la vendedora del `?ref=` (para el destino del WhatsApp). */
  vendedorTelefono?: string | null;
  /** Nombre de la vendedora del `?ref=` (ya saneado en el servidor). */
  vendedorNombre?: string | null;
  /** Fase 54: referencia interna cuando el link lo compartió una empleada. */
  referenciaInterna?: string | null;
  /** Fase 58: combos activos y disponibles del catálogo. */
  combos?: ComboCatalogo[];
  /** Fase 60: productos más guardados por el público. */
  favoritosTop?: ProductoFavorito[];
  /** F2: slug/id de combo a abrir desde `?combo=` al montar. */
  comboInicial?: string | null;
  /** F3b: sondeo de demanda activo (opcional). */
  sondeo?: SondeoPublico | null;
}

/**
 * Vidriera con filtros por categoría (Fase 7) + carrito de consulta (Fase 51).
 *
 * Es el único bloque interactivo del catálogo: filtra en memoria, sin recargar
 * ni volver a pedir la RPC. La grilla es 2 columnas en celular (tipo Instagram),
 * 3 en tablet y 4 en escritorio. Los productos sin stock se descartan acá
 * además de la RPC, para que nunca quede una tarjeta vacía.
 *
 * El carrito vive en memoria (no se persiste) y los favoritos en
 * `localStorage`: el catálogo no vende ni cobra, sólo arma una consulta.
 */
export function VidrieraCatalogo({
  negocio,
  productos,
  referido,
  vendedorTelefono,
  vendedorNombre,
  referenciaInterna,
  combos = [],
  favoritosTop = [],
  comboInicial,
  sondeo,
}: VidrieraCatalogoProps) {
  const visibles = useMemo(() => productosVisibles(productos), [productos]);
  const categorias = useMemo(() => categoriasCatalogo(visibles), [visibles]);
  const [categoria, setCategoria] = useState<string | null>(null);
  const [filtroRapido, setFiltroRapido] = useState<FiltroPromocion | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [menuCategorias, setMenuCategorias] = useState(false);
  const menuCategoriasRef = useRef<HTMLDivElement>(null);

  // E3/P2: carrito compartido con la ficha (sessionStorage + rehidratación).
  const {
    items: carrito,
    resumen,
    modalidad,
    setModalidad,
    abierto: carritoAbierto,
    abrir,
    cerrar,
    agregar,
    cambiarCantidad,
    quitar,
    vaciar,
  } = useCarritoCatalogo(negocio.id, visibles);
  // E4: favoritos persistidos en el dispositivo.
  const [favoritos, setFavoritos] = useState<string[]>([]);
  const [soloGuardados, setSoloGuardados] = useState(false);
  // Bloque 4: +1 optimista en el contador cuando el visitante marca el corazón.
  const [contadosLocales, setContadosLocales] = useState<Set<string>>(new Set());
  // P4: categorías elegidas en "¿Qué estás buscando?" (sólo en esta visita).
  const [categoriasInteres, setCategoriasInteres] = useState<string[]>([]);
  // P5c-bis: intereses guardados para la micro-sugerencia.
  const [interesesGuardados, setInteresesGuardados] = useState<string[]>([]);
  // Fase 58: combo abierto en el modal público.
  const [comboAbierto, setComboAbierto] = useState<ComboCatalogo | null>(null);
  const router = useRouter();

  // F2: `?combo=<slug>` abre el combo directo (una sola vez, con datos listos).
  const comboInicialHecho = useRef(false);
  useEffect(() => {
    if (comboInicialHecho.current || !comboInicial || combos.length === 0) {
      return;
    }
    comboInicialHecho.current = true;
    const encontrado = combos.find(
      (fila) => fila.slug === comboInicial || fila.id === comboInicial,
    );
    if (encontrado) setComboAbierto(encontrado);
  }, [comboInicial, combos]);

  useEffect(() => {
    setFavoritos(leerFavoritos());
    setInteresesGuardados(leerIntereses().categorias);
  }, []);

  const favoritosSet = useMemo(() => new Set(favoritos), [favoritos]);

  // Bloque 4: total público por producto (top) + +1 optimista del navegador.
  const baseFavoritos = useMemo(
    () => new Map(favoritosTop.map((fila) => [fila.producto.id, fila.favoritos])),
    [favoritosTop],
  );
  const guardadosDe = (productoId: string) =>
    contarFavoritos(
      baseFavoritos.get(productoId),
      contadosLocales.has(productoId) ? 1 : 0,
    );

  const alternar = (producto: ProductoCatalogo) => {
    const agregando = !favoritos.includes(producto.id);
    if (agregando) {
      // Fase 60: al agregar avisamos al contador público una vez por equipo.
      const yaContado = favoritoYaContadoEnEsteDispositivo(producto.id);
      void registrarFavoritoPublico(negocio.slug, producto.id);
      if (!yaContado) {
        setContadosLocales((previos) => new Set(previos).add(producto.id));
      }
    } else if (contadosLocales.has(producto.id)) {
      setContadosLocales((previos) => {
        const siguiente = new Set(previos);
        siguiente.delete(producto.id);
        return siguiente;
      });
    }
    setFavoritos((actual) => {
      const siguiente = alternarFavorito(actual, producto.id);
      guardarFavoritos(siguiente);
      return siguiente;
    });
  };

  const filtrados = useMemo(() => {
    const base = soloGuardados
      ? visibles.filter((producto) => favoritosSet.has(producto.id))
      : visibles;
    // P4: "Ver lo que me interesa" filtra por las categorías elegidas.
    const porInteres = filtrarPorIntereses(base, { categorias: categoriasInteres });
    return filtrarPorPromocion(
      filtrarCatalogo(porInteres, busqueda, categoria),
      filtroRapido,
    );
  }, [
    visibles,
    busqueda,
    categoria,
    filtroRapido,
    soloGuardados,
    favoritosSet,
    categoriasInteres,
  ]);

  // F3a: búsqueda sin resultados (sólo texto, sin filtros de categoría/etiqueta).
  const resultadosBusqueda = useMemo(
    () => filtrarCatalogo(visibles, busqueda, null),
    [visibles, busqueda],
  );

  useEffect(() => {
    const texto = busqueda.trim();
    if (!texto || resultadosBusqueda.length > 0) return;
    const timer = window.setTimeout(() => {
      void registrarBusquedaPublica(negocio.slug, texto, 0);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [busqueda, resultadosBusqueda.length, negocio.slug]);

  // Fase 50: cuántos productos hay detrás de cada chip, para no mostrar botones
  // que llevan a una grilla vacía sin explicación.
  const conteos = useMemo(() => conteosPorFiltro(visibles), [visibles]);
  const vacio = textoVacioFiltro(filtroRapido);
  // P5c-bis: una sola micro-sugerencia, siempre con datos reales.
  const sugerencia = useMemo(
    () =>
      sugerenciasDe({
        productos: visibles,
        intereses: { categorias: interesesGuardados },
      }),
    [visibles, interesesGuardados],
  );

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
    setSoloGuardados(false);
    setCategoriasInteres([]);
  };

  return (
    <section aria-labelledby="vidriera" className="mt-6 sm:mt-8">
      <CarruselDestacados
        negocio={negocio}
        productos={visibles}
        referido={referido}
        onAgregar={agregar}
        cantidadEnCarrito={(producto) =>
          carrito.find((item) => item.producto.id === producto.id)?.cantidad ?? 0
        }
        esFavorito={(producto) => favoritosSet.has(producto.id)}
        onFavorito={alternar}
      />

      <TiraFavoritos
        negocio={negocio}
        productos={favoritosTop}
        referido={referido}
      />

      <div
        className="mt-5 flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Filtros rápidos"
      >
        {conteos.map((filtro) => {
          const activo = filtroRapido === filtro.valor;
          const sinResultados = filtro.valor !== null && filtro.cantidad === 0;
          const deshabilitado = sinResultados && !activo;

          return (
            <button
              key={filtro.etiqueta}
              type="button"
              aria-pressed={activo}
              disabled={deshabilitado}
              title={
                deshabilitado ? "Sin productos con esta etiqueta" : undefined
              }
              onClick={() => setFiltroRapido(filtro.valor)}
              className={
                activo
                  ? "focus-ring inline-flex items-center gap-1.5 rounded-full border border-accent bg-accent px-3 py-2 text-sm font-semibold text-surface"
                  : deshabilitado
                    ? "inline-flex cursor-not-allowed items-center gap-1.5 rounded-full border border-line bg-surface-2/60 px-3 py-2 text-sm font-medium text-ink-3"
                    : "focus-ring inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-2 text-sm font-medium text-ink-2 transition hover:border-line-strong hover:text-ink"
              }
            >
              {filtro.etiqueta}
              <span
                aria-hidden="true"
                className={
                  activo
                    ? "tabular rounded-full bg-surface/25 px-1.5 text-[11px] font-semibold"
                    : "tabular rounded-full bg-surface-2 px-1.5 text-[11px] font-semibold text-ink-3"
                }
              >
                {filtro.cantidad}
              </span>
            </button>
          );
        })}

        {combos.length > 0 ? (
          <button
            type="button"
            onClick={() =>
              document.getElementById("combos")?.scrollIntoView({
                behavior: "smooth",
                block: "start",
              })
            }
            className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent-soft/60 px-3 py-2 text-sm font-semibold text-accent transition hover:border-accent"
          >
            <Layers aria-hidden="true" className="h-4 w-4" />
            Combos
            <span className="tabular rounded-full bg-surface/70 px-1.5 text-[11px] font-semibold">
              {combos.length}
            </span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={() =>
            document.getElementById("intereses-comprador")?.scrollIntoView({
              behavior: "smooth",
              block: "start",
            })
          }
          className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-2 text-sm font-medium text-ink-2 transition hover:border-line-strong hover:text-ink"
        >
          <Sparkles aria-hidden="true" className="h-4 w-4" />
          ¿Qué buscás?
        </button>

        {favoritos.length > 0 ? (
          <button
            type="button"
            aria-pressed={soloGuardados}
            onClick={() => setSoloGuardados((valor) => !valor)}
            className={
              soloGuardados
                ? "focus-ring inline-flex items-center gap-1.5 rounded-full border border-danger bg-danger px-3 py-2 text-sm font-semibold text-surface"
                : "focus-ring inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-2 text-sm font-medium text-ink-2 transition hover:border-line-strong hover:text-ink"
            }
          >
            <Heart
              aria-hidden="true"
              className={soloGuardados ? "h-4 w-4 fill-current" : "h-4 w-4"}
              strokeWidth={1.9}
            />
            Guardados
            <span
              aria-hidden="true"
              className={
                soloGuardados
                  ? "tabular rounded-full bg-surface/25 px-1.5 text-[11px] font-semibold"
                  : "tabular rounded-full bg-surface-2 px-1.5 text-[11px] font-semibold text-ink-3"
              }
            >
              {favoritos.length}
            </span>
          </button>
        ) : null}
      </div>

      <div className="mt-7 flex items-baseline justify-between gap-4 border-b border-line pb-2 sm:mt-8">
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
          {categoria || filtroRapido ? (
            <button
              type="button"
              onClick={limpiarFiltros}
              className="focus-ring rounded-full px-2 py-1 text-xs font-medium text-accent hover:underline"
            >
              Quitar filtros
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

      {categoriasInteres.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/40 bg-accent-soft/40 px-3 py-2 text-sm">
          <span className="text-ink-2">
            Mostrando lo que te interesa:{" "}
            <span className="font-semibold text-ink">
              {categoriasInteres.join(", ")}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setCategoriasInteres([])}
            className="focus-ring rounded-md px-2 py-1 text-sm font-semibold text-accent hover:underline"
          >
            Ver todo el catálogo
          </button>
        </div>
      ) : null}

      <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-7 sm:mt-6 md:grid-cols-3 md:gap-x-4 md:gap-y-9 xl:grid-cols-4">
        {filtrados.map((producto) => (
          <li key={producto.id} className="min-w-0">
            <TarjetaProducto
              negocio={negocio}
              producto={producto}
              referido={referido}
              onAgregar={agregar}
              cantidadEnCarrito={
                carrito.find((item) => item.producto.id === producto.id)?.cantidad ?? 0
              }
              favorito={favoritosSet.has(producto.id)}
              guardados={guardadosDe(producto.id)}
              onFavorito={alternar}
            />
          </li>
        ))}
      </ul>

      {filtrados.length === 0 ? (
        <div className="mt-6 flex flex-col items-center rounded-xl border border-line bg-surface px-6 py-10 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-accent">
            {soloGuardados ? (
              <Heart aria-hidden="true" className="h-7 w-7" strokeWidth={1.7} />
            ) : (
              <SearchX aria-hidden="true" className="h-7 w-7" strokeWidth={1.7} />
            )}
          </span>
          <h3 className="mt-4 font-display text-xl text-ink">
            {soloGuardados && favoritos.length === 0 && !vacio
              ? "Todavía no guardaste productos"
              : vacio
                ? vacio.titulo
                : "No encontramos nada con esa búsqueda"}
          </h3>
          <p className="mt-1 max-w-xs text-sm text-ink-2">
            {soloGuardados && favoritos.length === 0 && !vacio
              ? "Tocá el corazón de un producto para volver a encontrarlo acá."
              : vacio
                ? vacio.detalle
                : "Probá con otra palabra o quitá el filtro de categoría."}
          </p>
          <button
            type="button"
            onClick={limpiarFiltros}
            className="focus-ring mt-5 inline-flex min-h-[44px] items-center justify-center rounded-md bg-ink px-5 text-sm font-semibold text-paper transition hover:bg-ink-2"
          >
            {soloGuardados || vacio ? "Ver todas las prendas" : "Limpiar búsqueda"}
          </button>
        </div>
      ) : null}

      {/* Fase 58: combos del catálogo (oferta descriptiva, sin venta directa). */}
      {combos.length > 0 ? (
        <section aria-labelledby="combos" className="mt-10 scroll-mt-24">
          <div className="flex items-center justify-between gap-3 border-b border-line pb-2">
            <h2 id="combos" className="eyebrow">
              Combos
            </h2>
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-2">
              {combos.length === 1 ? "1 combo" : `${combos.length} combos`}
            </p>
          </div>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {combos.map((combo) => {
              const total = totalCombo(
                lineasDesdeCombo(combo, visibles),
                combo.descuento_pct,
              ).total;
              return (
                <li key={combo.id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setComboAbierto(combo)}
                    className="focus-ring flex w-full items-start gap-3 rounded-xl border border-line bg-surface p-3 text-left transition hover:border-line-strong"
                  >
                    {combo.imagen_url ? (
                      <img
                        src={combo.imagen_url}
                        alt=""
                        aria-hidden="true"
                        loading="lazy"
                        className="aspect-square h-16 w-16 shrink-0 rounded-lg border border-line object-cover"
                      />
                    ) : (
                      <span className="flex aspect-square h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2 text-ink-3">
                        <Package aria-hidden="true" className="h-6 w-6" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate font-semibold text-ink">
                          {combo.nombre}
                        </span>
                        {combo.descuento_pct > 0 ? (
                          <span className="shrink-0 rounded-full bg-danger px-1.5 py-0.5 text-[10px] font-bold text-white">
                            −{combo.descuento_pct}%
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block text-sm text-ink-2">
                        {combo.items.length} productos · desde {formatMoney(total)}
                      </span>
                      {combo.etiqueta ? (
                        <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-wide text-ink-3">
                          {combo.etiqueta}
                        </span>
                      ) : null}
                      <span className="mt-1 block text-sm font-semibold text-accent">
                        Ver combo →
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {/* F3b: sondeo de demanda (si hay uno activo). */}
      {sondeo ? <SondeoDemanda sondeo={sondeo} /> : null}

      {/* P4: intereses opcionales del comprador (sólo en el dispositivo). */}
      <div id="intereses-comprador" className="scroll-mt-24">
        <InteresesComprador
          categorias={categorias}
          onVerInteres={(elegidas) => {
            setCategoriasInteres(elegidas);
            setSoloGuardados(false);
          }}
          onVerTodo={() => setCategoriasInteres([])}
        />
      </div>

      {/* E3: barra del carrito + consulta (el catálogo no vende ni cobra). */}
      {carrito.length > 0 ? (
        <>
          <div className="h-20" aria-hidden="true" />
          <div className="fixed inset-x-3 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-2xl sm:inset-x-auto sm:left-1/2 sm:w-[min(36rem,calc(100vw-2rem))] sm:-translate-x-1/2">
          <button
            type="button"
            onClick={() => abrir()}
            className="focus-ring flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl border border-white/15 bg-ink px-4 text-paper shadow-2xl transition hover:opacity-95"
          >
            <span className="flex items-center gap-2 text-sm font-semibold">
              <ShoppingBag aria-hidden="true" className="h-5 w-5" />
              {resumen.unidades} {resumen.unidades === 1 ? "unidad" : "unidades"}
              <span className="text-paper/60">·</span>
              <span className="tabular">{formatMoney(resumen.total)}</span>
            </span>
            <span className="rounded-full bg-accent px-3 py-1.5 text-sm font-semibold text-surface">
              Ver consulta
            </span>
          </button>
          </div>
        </>
      ) : null}

      <CarritoConsulta
        open={carritoAbierto}
        onClose={cerrar}
        items={carrito}
        onCantidad={cambiarCantidad}
        onQuitar={quitar}
        onVaciar={vaciar}
        modalidad={modalidad}
        onModalidad={setModalidad}
        negocio={negocio}
        vendedorTelefono={vendedorTelefono}
        vendedorNombre={vendedorNombre}
        referenciaInterna={referenciaInterna}
        referido={referido}
      />

      <SugerenciaDiscreta
        sugerencia={sugerencia}
        elevada={carrito.length > 0}
        pausada={carritoAbierto}
        onNavegar={(elegida) => {
          if (elegida.productoSlug) {
            router.push(
              urlProducto(negocio.slug, elegida.productoSlug, referido),
            );
            return;
          }
          if (elegida.categoria) setCategoria(elegida.categoria);
        }}
      />

      {comboAbierto ? (
        <ComboPublicoModal
          negocio={negocio}
          combo={comboAbierto}
          catalogo={visibles}
          referido={referido}
          vendedorTelefono={vendedorTelefono}
          vendedorNombre={vendedorNombre}
          referenciaInterna={referenciaInterna}
          onClose={() => setComboAbierto(null)}
        />
      ) : null}
    </section>
  );
}
