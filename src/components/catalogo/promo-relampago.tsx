"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock3, Flame } from "lucide-react";

import { ControlCantidadConsulta } from "./control-cantidad-consulta";

import {
  precioCatalogo,
  preciosProducto,
  urlProducto,
  type NegocioCatalogo,
  type ProductoCatalogo,
} from "@/lib/catalogo";
import {
  cuentaRegresiva,
  type PromoPublica,
} from "@/lib/promoRelampago";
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
  cantidadEnCarrito = 0,
  onAgregar,
  onRestar,
  compacto = false,
  onCerrar,
}: {
  negocio: NegocioCatalogo;
  promo: PromoPublica | null | undefined;
  referido?: string | null;
  cantidadEnCarrito?: number;
  onAgregar?: (producto: ProductoCatalogo) => void;
  onRestar?: (producto: ProductoCatalogo) => void;
  /** Variante vertical para compartir la fila con Destacados en móvil. */
  compacto?: boolean;
  onCerrar?: () => void;
}) {
  const [ahora, setAhora] = useState<number | null>(null);
  const avisoCierre = useRef(false);

  useEffect(() => {
    setAhora(Date.now());
    const timer = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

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

  const precios = preciosProducto(producto);
  const mensaje =
    promo.mensaje.trim() ||
    "Promoción válida hasta agotar stock o que termine el contador.";
  const href = urlProducto(
    negocio.slug,
    producto.slug ?? producto.id,
    referido,
  );

  return (
    <section
      aria-labelledby="promo-relampago"
      className="mt-0 overflow-hidden rounded-xl border border-amber/40 bg-surface shadow-sm"
    >
      <div
        className={
          compacto
            ? "flex flex-col gap-2 p-2"
            : "grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] gap-3 p-3 sm:grid-cols-[minmax(0,12rem)_1fr] sm:gap-4 sm:p-4"
        }
      >
        <Link
          href={href}
          className="marco-foto-vertical focus-ring relative block h-fit self-start overflow-hidden rounded-xl border border-line bg-surface"
          aria-label={`Ver ${producto.nombre}`}
        >
          <ImagenProducto
            producto={producto}
            alt={producto.nombre}
            aspecto="4/5"
            encuadre="cover"
            className="rounded-xl"
          />
          <span className="absolute left-2 top-2 z-20 inline-flex items-center gap-1 rounded-full bg-amber px-2 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-ink shadow-sm">
            <Flame aria-hidden="true" className="h-3 w-3" strokeWidth={2.2} />
            Relámpago
          </span>
        </Link>

        <div className="flex min-w-0 flex-col">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="eyebrow text-[9px]">PROMO DEL DÍA</p>
              <h2
                id="promo-relampago"
                className="font-display text-lg font-semibold text-ink sm:text-xl"
              >
                {producto.nombre}
              </h2>
            </div>
            {producto.stock_actual <= 3 ? (
              <span className="rounded-full border border-danger/40 bg-danger-soft px-2 py-1 text-[10px] font-semibold text-danger">
                {producto.stock_actual === 1
                  ? "Última unidad"
                  : `Quedan ${producto.stock_actual}`}
              </span>
            ) : (
              <span className="text-[11px] font-medium text-ink-3">
                Stock: {producto.stock_actual}
              </span>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-baseline gap-2">
            {precios.oferta ? (
              <span className="text-sm text-ink-3 line-through">
                {precioCatalogo(precios.contado)}
              </span>
            ) : null}
            <span className="amount text-xl font-bold text-danger">
              {precioCatalogo(precios.contadoVigente)}
            </span>
            {precios.resumenCuotas ? (
              <span className="text-xs text-ink-2">
                En cuotas: {precios.resumenCuotas}
              </span>
            ) : null}
          </div>

          <p className="mt-2 text-xs leading-snug text-ink-2">{mensaje}</p>

          <div
            className="mt-3 flex flex-wrap items-center gap-2"
            aria-label="Tiempo restante de la promoción"
          >
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-3">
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
            {onAgregar && onRestar ? (
              <ControlCantidadConsulta
                producto={producto}
                cantidad={cantidadEnCarrito}
                onAgregar={onAgregar}
                onRestar={onRestar}
                className={compacto ? "w-full" : "min-w-[10.5rem]"}
              />
            ) : null}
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
