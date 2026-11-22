"use client";

import Link from "next/link";
import {
  Gift,
  Heart,
  Minus,
  PartyPopper,
  Plus,
  ShoppingBag,
  Sparkles,
  Trash2,
  Wrench,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  precioCatalogo,
  preciosProducto,
  resumenCuotasCoherente,
  textoCuotas,
  urlProducto,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import { textoEscasez } from "./carrito";
import { ImagenProducto } from "./imagen-producto";
import type { MotivoOcasion } from "@/lib/calendarioEstacional";

export interface TarjetaProductoProps {
  negocio: NegocioCatalogo;
  producto: ProductoCatalogo;
  /** Nombre de quien recomendó (llega por `?ref=` y se propaga a la ficha). */
  referido?: string | null;
  /** E3: agrega al carrito (sin salir de la vidriera). */
  onAgregar?: (producto: ProductoCatalogo) => void;
  /** Fase 73: resta una unidad sin abrir la consulta. */
  onRestar?: (producto: ProductoCatalogo) => void;
  /** Fase 73: quita el producto de la consulta. */
  onQuitar?: (producto: ProductoCatalogo) => void;
  /** Fase 74: insignia sólo para tarjetas dentro del bloque de ocasión. */
  insigniaOcasion?: {
    etiqueta: string;
    motivo: MotivoOcasion;
  } | null;
  /** E3: unidades ya elegidas en el carrito. */
  cantidadEnCarrito?: number;
  /** E4: favoritos guardados en el dispositivo. */
  favorito?: boolean;
  /** Bloque 4: total público de guardados (♥ N). */
  guardados?: number | null;
  onFavorito?: (producto: ProductoCatalogo) => void;
}

/**
 * Ficha de la vidriera estilo Instagram: foto 4:5, nombre a una línea y precio.
 *
 * La imagen y el nombre son UN solo link a la ficha (sin links anidados). El
 * aviso de stock aparece con 1 a 3 unidades (dato real), y las acciones de
 * carrito/favoritos se muestran solo cuando la vidriera pasa los callbacks.
 */
export function TarjetaProducto({
  negocio,
  producto,
  referido,
  onAgregar,
  onRestar,
  onQuitar,
  insigniaOcasion,
  cantidadEnCarrito = 0,
  favorito = false,
  guardados,
  onFavorito,
}: TarjetaProductoProps) {
  const escasez = textoEscasez(producto.stock_actual);
  const guardadosNumero = Math.trunc(Number(guardados));
  const etiquetas = producto.etiquetas ?? [];
  // Fase 41: una sola regla para los dos precios (contado con oferta + cuotas).
  const { oferta } = preciosProducto(producto);
  const resumenCuotas = resumenCuotasCoherente(producto);
  const IconoInsignia = insigniaOcasion
    ? {
        regalo: Gift,
        madre: Heart,
        padre: Wrench,
        nino: PartyPopper,
        generico: Sparkles,
      }[insigniaOcasion.motivo]
    : null;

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
    <article className="catalogo-card group flex h-full flex-col overflow-hidden rounded-xl border border-line shadow-sm transition-[border-color,box-shadow] duration-200 ease-paper hover:border-line-strong hover:shadow-md">
      <div className="relative">
        <Link
          href={urlProducto(negocio.slug, producto.slug ?? producto.id, referido)}
          className="focus-ring block overflow-hidden"
        >
          <ImagenProducto producto={producto} alt="" className="rounded-none" aspecto="square" />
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
            title={favorito ? "Quitar de guardados" : "Guardar para después"}
            className="focus-ring absolute right-1.5 top-1.5 z-20 inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-full bg-surface/90 px-2 text-ink shadow-sm backdrop-blur-sm transition hover:bg-surface"
          >
            <Heart
              aria-hidden="true"
              className={favorito ? "h-4 w-4 fill-danger text-danger" : "h-4 w-4"}
              strokeWidth={1.9}
            />
            {Number.isFinite(guardadosNumero) && guardadosNumero > 0 ? (
              <span className="tabular text-[11px] font-bold leading-none">
                {guardadosNumero}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col p-2.5 sm:p-3">
        <Link
          href={urlProducto(negocio.slug, producto.slug ?? producto.id, referido)}
          className="focus-ring"
        >
          <h3 className="line-clamp-2 min-h-[2.15rem] font-display text-[0.95rem] font-semibold leading-snug text-ink group-hover:underline group-hover:underline-offset-4">
            {producto.nombre}
          </h3>
        </Link>

        {insigniaOcasion && IconoInsignia ? (
          <span className="mt-1 inline-flex w-fit max-w-full items-center gap-1 rounded-full bg-accent-soft/75 px-2 py-0.5 text-[10px] font-semibold leading-tight text-accent">
            <IconoInsignia
              aria-hidden="true"
              className="h-3 w-3 shrink-0"
              strokeWidth={1.9}
            />
            <span className="truncate">{insigniaOcasion.etiqueta}</span>
          </span>
        ) : null}

        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          {oferta ? (
            <span className="flex flex-wrap items-baseline gap-1.5">
              <span className="text-xs text-ink-3 line-through">
                {precioCatalogo(producto.precio_venta)}
              </span>
              <span className="amount text-[1.2rem] font-bold leading-none text-danger">
                {precioCatalogo(oferta)}
              </span>
            </span>
          ) : (
            <span className="amount text-[1.2rem] font-bold leading-none text-ink">
              {precioCatalogo(producto.precio_venta)}
            </span>
          )}
          {escasez ? (
            <Badge tone="danger" className="shrink-0 text-[0.65rem]">
              {escasez}
            </Badge>
          ) : null}
        </div>

        {resumenCuotas ? (
          <p className="mt-0.5 text-[0.7rem] font-medium leading-tight text-ink-2">
            En cuotas: {resumenCuotas}
          </p>
        ) : null}

        {producto.variantes && producto.variantes.length > 0 ? (
          <p className="mt-1 hidden truncate text-[0.7rem] text-ink-2 sm:block">
            {producto.variantes.length}{" "}
            {producto.variantes.length === 1 ? "color" : "colores"} disponibles
          </p>
        ) : null}

        {onAgregar ? (
          cantidadEnCarrito > 0 && (onRestar || onQuitar) ? (
            <div className="mt-auto flex min-h-[44px] items-stretch gap-1">
              {onRestar ? (
                <button
                  type="button"
                  onClick={() => onRestar(producto)}
                  aria-label={`Restar una unidad de ${producto.nombre}`}
                  title="Restar una unidad"
                  className="focus-ring inline-flex w-10 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-ink-2 transition hover:border-line-strong hover:bg-surface-2"
                >
                  <Minus aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                </button>
              ) : null}
              <span className="flex min-w-0 flex-1 flex-col items-center justify-center rounded-md border border-line bg-surface-2/60 px-1 text-center">
                <span className="text-[10px] font-medium leading-tight text-ink-3">
                  En la consulta
                </span>
                <span className="tabular text-xs font-bold leading-tight text-ink">
                  {cantidadEnCarrito}
                </span>
              </span>
              {onQuitar ? (
                <button
                  type="button"
                  onClick={() => onQuitar(producto)}
                  aria-label={`Quitar ${producto.nombre} de la consulta`}
                  title="Quitar de la consulta"
                  className="focus-ring inline-flex w-10 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-ink-3 transition hover:border-danger/40 hover:bg-danger-soft/30 hover:text-danger"
                >
                  <Trash2 aria-hidden="true" className="h-4 w-4" strokeWidth={1.9} />
                </button>
              ) : null}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onAgregar(producto)}
              className="focus-ring mt-auto inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-2 text-xs font-semibold text-ink transition hover:border-line-strong hover:bg-surface-2"
            >
              {cantidadEnCarrito > 0 ? (
                <>
                  <ShoppingBag aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.9} />
                  En la consulta · {cantidadEnCarrito}
                </>
              ) : (
                <>
                  <Plus aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
                  Agregar
                </>
              )}
            </button>
          )
        ) : null}
      </div>
    </article>
  );
}
