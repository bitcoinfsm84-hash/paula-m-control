"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useVisible } from "@/hooks/useVisible";
import Link from "next/link";
import { ArrowRight, Clock3, Flame } from "lucide-react";

import {
  precioCatalogo,
  preciosProducto,
  urlProducto,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import {
  cuentaRegresiva,
  calcularDescuentoPromo,
  type PromoPublica,
} from "@/lib/promoRelampago";
import { cn } from "@/lib/utils";
import { ImagenProducto } from "./imagen-producto";

/**
 * Segundo cuadro del catálogo: promo relámpago con contador en vivo.
 *
 * Se apaga solo al vencer, al agotarse el stock o cuando la dueña la apaga.
 * El servidor ya entrega el producto validado; acá sólo se actualiza el reloj.
 */
export function PromoRelampago({
  negocio,
  promo,
  referido,
  compacto = false,
  onCerrar,
}: {
  negocio: NegocioCatalogo;
  promo: PromoPublica | null | undefined;
  referido?: string | null;
  /** Variante vertical para compartir la fila con Destacados en móvil. */
  compacto?: boolean;
  onCerrar?: () => void;
}) {
  const [ahora, setAhora] = useState<number | null>(null);
  const avisoCierre = useRef(false);
  const contenedorRef = useRef<HTMLElement | null>(null);
  const visible = useVisible(contenedorRef);

  useEffect(() => {
    if (!visible) return;
    setAhora(Date.now());
    const timer = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [visible]);

  const producto = promo?.producto;
  const cuenta = useMemo(() => {
    if (!promo || ahora == null) return null;
    return cuentaRegresiva(promo.terminaEn, ahora);
  }, [ahora, promo]);

  useEffect(() => {
    if (!cuenta?.vencida || avisoCierre.current) return;
    avisoCierre.current = true;
    onCerrar?.();
  }, [cuenta?.vencida, onCerrar]);

  if (!promo || !producto || (producto.stock_actual ?? 0) <= 0) return null;
  if (cuenta?.vencida) return null;

  const precios = preciosProducto(producto, negocio.moneda);
  const descuento = calcularDescuentoPromo(
    producto.precio_venta,
    promo.descuentoPorcentaje,
    promo.precioPromocional,
  );
  const precioPromo = descuento?.promocional ?? precios.contadoVigente;
  const mensaje =
    promo.mensaje.trim() ||
    "Promoción válida hasta agotar stock o que termine el contador.";
  const href = urlProducto(
    negocio.slug,
    producto.slug ?? producto.id,
    referido,
  );

  if (compacto) {
    return (
      <section
        ref={contenedorRef}
        aria-labelledby="promo-relampago"
        className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-amber/40 bg-surface p-1.5 shadow-sm"
      >
        <div className="relative min-h-0 flex-[1.55] overflow-hidden rounded-lg border border-line bg-surface">
          <Link
            href={href}
            onClick={(evento) => {
              evento.preventDefault();
              window.location.assign(href);
            }}
            className="marco-foto-vertical focus-ring absolute inset-0 block overflow-hidden rounded-lg"
            aria-label={`Ver ${producto.nombre}`}
          >
            <ImagenProducto
              producto={producto}
              alt={producto.nombre}
              aspecto="4/5"
              encuadre="cover"
              className="aspect-auto h-full rounded-lg"
            />
          </Link>

          <span className="pointer-events-none absolute left-1.5 top-1.5 z-30 inline-flex max-w-[52%] items-center gap-0.5 whitespace-nowrap rounded-full bg-amber px-1 py-0.5 text-[8px] font-bold uppercase tracking-[0.04em] text-ink shadow-sm">
            <Flame aria-hidden="true" className="h-2.5 w-2.5 shrink-0" strokeWidth={2.2} />
            Relámpago
          </span>
        </div>

        <div className="flex min-h-0 flex-1 flex-col px-0.5 pt-1.5">
          <h2
            id="promo-relampago"
            className="line-clamp-2 break-words font-display text-sm font-semibold leading-snug text-ink"
          >
            {producto.nombre}
          </h2>
          <p className="mt-1 text-base font-bold leading-none text-danger">
            {precioCatalogo(precioPromo, negocio.moneda)}
          </p>
          {descuento ? (
            <p className="mt-1 flex items-baseline gap-1 text-[10px]">
              <span className="text-ink-3 line-through">
                {precioCatalogo(descuento.normal, negocio.moneda)}
              </span>
              <span className="rounded-full bg-danger-soft px-1 py-0.5 text-[8px] font-bold text-danger">
                -{descuento.porcentaje}% OFF
              </span>
            </p>
          ) : null}
          <div
            className="mt-1.5 flex items-center gap-0.5"
            role="timer"
            aria-live="off"
            aria-label="Tiempo restante de la promoción"
          >
            {[
              { valor: cuenta?.dias, etiqueta: "días" },
              { valor: cuenta?.horas, etiqueta: "hs" },
              { valor: cuenta?.minutos, etiqueta: "min" },
              { valor: cuenta?.segundos, etiqueta: "seg" },
            ].map((parte) => (
              <span
                key={parte.etiqueta}
                className="inline-flex min-w-7 flex-col items-center rounded border border-line bg-surface-2 px-0.5 py-0.5"
              >
                <span className="tabular text-[10px] font-bold leading-none text-ink">
                  {parte.valor == null
                    ? "--"
                    : String(parte.valor).padStart(2, "0")}
                </span>
                <span className="mt-0.5 text-[6px] uppercase tracking-wide text-ink-3">
                  {parte.etiqueta}
                </span>
              </span>
            ))}
          </div>
          {promo.cuotasCantidad && promo.montoCuota ? (
            <p className="mt-1 text-[9px] font-medium text-ink-2">
              {promo.cuotasCantidad} cuotas de {precioCatalogo(promo.montoCuota, negocio.moneda)}
            </p>
          ) : null}
          <Link
            href={href}
            onClick={(evento) => {
              evento.preventDefault();
              window.location.assign(href);
            }}
            className="focus-ring mt-auto inline-flex min-h-[30px] w-full items-center justify-center gap-1 rounded-md bg-ink px-2 text-[11px] font-semibold text-paper transition hover:opacity-90"
          >
            Ver producto
            <ArrowRight aria-hidden="true" className="h-3 w-3" />
          </Link>
        </div>
      </section>
    );
  }
  return (
    <section
      ref={contenedorRef}
      aria-labelledby="promo-relampago"
      className={cn(
        "mt-0 overflow-hidden rounded-xl border border-amber/40 bg-surface shadow-sm",
        compacto && "flex h-full min-h-0 flex-col",
      )}
    >
      <div
        className={
          compacto
            ? "flex min-h-0 flex-1 flex-col gap-1.5 p-1.5"
            : "grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] gap-3 p-3 sm:grid-cols-[minmax(0,12rem)_1fr] sm:gap-4 sm:p-4"
        }
      >
        <Link
          href={href}
          className={cn(
            "marco-foto-vertical focus-ring relative block overflow-hidden rounded-xl border border-line bg-surface",
            compacto ? "min-h-0 flex-1" : "h-fit self-start",
          )}
          aria-label={`Ver ${producto.nombre}`}
        >
          <ImagenProducto
            producto={producto}
            alt={producto.nombre}
            aspecto="4/5"
            encuadre="cover"
            className={compacto ? "aspect-auto h-full rounded-xl" : "rounded-xl"}
          />
          <span className="absolute left-2 top-2 z-20 inline-flex items-center gap-1 rounded-full bg-amber px-2 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-ink shadow-sm">
            <Flame aria-hidden="true" className="h-3 w-3" strokeWidth={2.2} />
            Relámpago
          </span>
        </Link>

        <div className={compacto ? "shrink-0" : "flex min-w-0 flex-col"}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className={compacto ? "hidden" : "eyebrow text-[9px]"}>PROMO DEL DÍA</p>
            <h2
                id="promo-relampago"
                className={compacto ? "line-clamp-2 font-display text-sm font-semibold text-ink" : "font-display text-lg font-semibold text-ink sm:text-xl"}
              >
                {producto.nombre}
              </h2>
            </div>
            {producto.stock_actual <= 3 ? (
              <span className={compacto ? "hidden" : "rounded-full border border-danger/40 bg-danger-soft px-2 py-1 text-[10px] font-semibold text-danger"}>
                {producto.stock_actual === 1
                  ? "Última unidad"
                  : `Quedan ${producto.stock_actual}`}
              </span>
            ) : (
              <span className={compacto ? "hidden" : "text-[11px] font-medium text-ink-3"}>
                Stock: {producto.stock_actual}
              </span>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-baseline gap-2">
            {descuento || precios.oferta ? (
              <span className="text-sm text-ink-3 line-through">
                {precioCatalogo(
                  descuento?.normal ??
                    precios.contado,
                  negocio.moneda,
                )}
              </span>
            ) : null}
            <span className="amount text-xl font-bold text-danger">
              {precioCatalogo(precioPromo, negocio.moneda)}
            </span>
            {descuento ? (
              <span className="rounded-full bg-danger-soft px-1.5 py-0.5 text-[10px] font-bold text-danger">
                -{descuento.porcentaje}% OFF
              </span>
            ) : null}
            {!compacto && precios.resumenCuotas ? (
              <span className="text-xs text-ink-2">
                En cuotas:{" "}
                <span className="whitespace-nowrap tabular-nums">
                  {precios.resumenCuotas}
                </span>
              </span>
            ) : null}
          </div>

          <p className={compacto ? "hidden" : "mt-2 text-xs leading-snug text-ink-2"}>{mensaje}</p>

          {promo.cuotasCantidad && promo.montoCuota ? (
            <p className={compacto ? "hidden" : "mt-1 text-xs font-medium text-ink-2"}>
              Plan de la oferta: {promo.cuotasCantidad} cuotas de{" "}
              {precioCatalogo(promo.montoCuota, negocio.moneda)}.
            </p>
          ) : null}

          <div
            className="mt-3 flex flex-wrap items-center gap-2"
            aria-label="Tiempo restante de la promoción"
          >
            <span className={compacto ? "hidden" : "inline-flex items-center gap-1 text-[11px] font-semibold text-ink-3"}>
              <Clock3 aria-hidden="true" className="h-3.5 w-3.5" />
              Termina en
            </span>
            <div className="flex items-center gap-1" role="timer" aria-live="off">
              {[
                { valor: cuenta?.dias, etiqueta: "días" },
                { valor: cuenta?.horas, etiqueta: "hs" },
                { valor: cuenta?.minutos, etiqueta: "min" },
                { valor: cuenta?.segundos, etiqueta: "seg" },
              ].map((parte) => (
                <span
                  key={parte.etiqueta}
                  className="inline-flex min-w-9 flex-col items-center rounded-md border border-line bg-surface-2/60 px-1.5 py-1"
                >
                  <span className="tabular text-sm font-bold leading-none text-ink">
                    {parte.valor == null
                      ? "--"
                      : String(parte.valor).padStart(2, "0")}
                  </span>
                  <span className="mt-0.5 text-[8px] uppercase tracking-wide text-ink-3">
                    {parte.etiqueta}
                  </span>
                </span>
              ))}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Link
              href={href}
              className="focus-ring inline-flex min-h-[40px] items-center gap-1 text-xs font-semibold text-accent hover:underline hover:underline-offset-4"
            >
              Ver producto
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
