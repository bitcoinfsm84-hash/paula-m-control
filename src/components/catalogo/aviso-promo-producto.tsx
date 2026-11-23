"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useVisible } from "@/hooks/useVisible";
import { Clock3, Flame } from "lucide-react";

import {
  cuentaRegresiva,
  type PromoPublica,
} from "@/lib/promoRelampago";

/** Aviso de oferta relámpago dentro de la ficha del producto. */
export function AvisoPromoProducto({
  promo,
}: {
  promo: PromoPublica | null | undefined;
}) {
  const [ahora, setAhora] = useState<number | null>(null);
  const contenedorRef = useRef<HTMLElement | null>(null);
  const visible = useVisible(contenedorRef);

  useEffect(() => {
    if (!visible) return;
    setAhora(Date.now());
    const timer = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [visible]);

  const cuenta = useMemo(
    () => (promo && ahora != null ? cuentaRegresiva(promo.terminaEn, ahora) : null),
    [ahora, promo],
  );

  if (!promo || !cuenta || cuenta.vencida) return null;

  return (
    <section
      ref={contenedorRef}
      aria-label="Oferta relámpago"
      className="mb-4 rounded-xl border border-amber/40 bg-amber-soft/40 px-3 py-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
          <Flame aria-hidden="true" className="h-4 w-4 text-amber" />
          Oferta relámpago
        </p>
        <div
          className="flex items-center gap-1"
          role="timer"
          aria-live="off"
          aria-label="Tiempo restante de la oferta relámpago"
        >
          <Clock3 aria-hidden="true" className="mr-0.5 h-3.5 w-3.5 text-ink-3" />
          {[
            { valor: cuenta.dias, etiqueta: "d" },
            { valor: cuenta.horas, etiqueta: "h" },
            { valor: cuenta.minutos, etiqueta: "m" },
            { valor: cuenta.segundos, etiqueta: "s" },
          ].map((parte) => (
            <span
              key={parte.etiqueta}
              className="inline-flex min-w-8 items-baseline justify-center gap-0.5 rounded-md border border-line bg-surface px-1 py-0.5"
            >
              <strong className="tabular text-xs text-ink">
                {String(parte.valor).padStart(2, "0")}
              </strong>
              <span className="text-[8px] uppercase text-ink-3">{parte.etiqueta}</span>
            </span>
          ))}
        </div>
      </div>
      <p className="mt-1 text-xs leading-snug text-ink-2">
        {promo.mensaje.trim() ||
          "Precio especial por tiempo limitado o hasta agotar stock."}
      </p>
    </section>
  );
}
