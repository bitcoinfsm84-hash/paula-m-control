"use client";

import { useEffect, useState } from "react";

import {
  MONEDAS,
  MONEDA_VISTA_DEFAULT,
  normalizarMonedaVista,
  type Moneda,
} from "@/lib/monedas";
import { cn } from "@/lib/utils";

/**
 * Moneda de **vista** del Superadmin (Fase 85).
 *
 * No cambia nada en la base: convierte el MRR (que se guarda en ARS) a la
 * moneda elegida con las tasas de referencia estáticas. Se recuerda por
 * navegador en `localStorage`; si el storage está bloqueado, queda en memoria.
 */

const CLAVE = "pm:sa:moneda-vista";
const DEFAULT: Moneda = MONEDA_VISTA_DEFAULT;

export function useMonedaVista(): [Moneda, (moneda: Moneda) => void] {
  const [moneda, setMoneda] = useState<Moneda>(DEFAULT);

  useEffect(() => {
    try {
      const guardada = window.localStorage.getItem(CLAVE);
      if (guardada) setMoneda(normalizarMonedaVista(guardada));
    } catch {
      /* storage bloqueado */
    }
  }, []);

  const cambiar = (siguiente: Moneda) => {
    setMoneda(siguiente);
    try {
      window.localStorage.setItem(CLAVE, siguiente);
    } catch {
      /* storage bloqueado */
    }
  };

  return [moneda, cambiar];
}

export function SelectorMonedaVista({
  value,
  onChange,
  tono = "oscuro",
  className,
}: {
  value: Moneda;
  onChange: (moneda: Moneda) => void;
  tono?: "claro" | "oscuro";
  className?: string;
}) {
  return (
    <label
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-semibold",
        tono === "oscuro" ? "text-paper/70" : "text-ink-2",
        className,
      )}
    >
      <span className="sr-only">Moneda de vista</span>
      <select
        value={value}
        onChange={(evento) => onChange(normalizarMonedaVista(evento.target.value))}
        className={cn(
          "focus-ring min-h-[34px] rounded-md border px-2 text-xs font-semibold",
          tono === "oscuro"
            ? "border-paper/25 bg-transparent text-paper"
            : "border-line bg-surface text-ink",
        )}
      >
        {MONEDAS.map((codigo) => (
          <option
            key={codigo}
            value={codigo}
            className={tono === "oscuro" ? "bg-ink text-paper" : undefined}
          >
            {codigo}
          </option>
        ))}
      </select>
    </label>
  );
}
