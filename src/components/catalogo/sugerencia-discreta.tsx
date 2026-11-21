"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  puedeMostrarSugerencia,
  type Sugerencia,
} from "./sugerencias";

const CLAVE_VISTAS = "pm:catalogo:sugerencias:vistas";
const CLAVE_ULTIMA = "pm:catalogo:sugerencias:ultima";
const ESPERA_MS = 6000;
const DURACION_MS = 6000;
const MAX_VISTAS = 20;

function leerJson(clave: string): unknown {
  if (typeof window === "undefined") return null;
  try {
    return JSON.parse(window.sessionStorage.getItem(clave) ?? "null");
  } catch {
    return null;
  }
}

function leerVistas(): string[] {
  const valor = leerJson(CLAVE_VISTAS);
  return Array.isArray(valor)
    ? valor.filter((item): item is string => typeof item === "string")
    : [];
}

function leerUltima(): number | null {
  const valor = leerJson(CLAVE_ULTIMA);
  if (!valor || typeof valor !== "object") return null;
  const ts = Number((valor as { ts?: unknown }).ts);
  return Number.isFinite(ts) ? ts : null;
}

function registrar(id: string): void {
  if (typeof window === "undefined") return;
  try {
    const vistas = leerVistas();
    const nuevas = (vistas.includes(id) ? vistas : [...vistas, id]).slice(
      -MAX_VISTAS,
    );
    window.sessionStorage.setItem(CLAVE_VISTAS, JSON.stringify(nuevas));
    window.sessionStorage.setItem(
      CLAVE_ULTIMA,
      JSON.stringify({ id, ts: Date.now() }),
    );
  } catch {
    /* storage bloqueado: igual se muestra una vez por render */
  }
}

/**
 * Micro-aviso discreto abajo (P5c-bis).
 *
 * - Aparece ~6 s después y dura ~6 s; se pausa al pasar el mouse.
 * - 1 por sesión por id + cooldown de 30 min (sessionStorage).
 * - `role="status"` + botón cerrar; nunca tapa la barra del carrito (offset).
 * - Sin animación: compatible con `prefers-reduced-motion` por defecto.
 */
export function SugerenciaDiscreta({
  sugerencia,
  elevada = false,
  pausada = false,
  onNavegar,
}: {
  sugerencia: Sugerencia | null;
  /** Hay ítems en el carrito: se corre para no tapar la barra. */
  elevada?: boolean;
  /** Carrito/sheet abierto: no se muestra. */
  pausada?: boolean;
  onNavegar: (sugerencia: Sugerencia) => void;
}) {
  const [visible, setVisible] = useState(false);
  const [listo, setListo] = useState(false);
  const [hover, setHover] = useState(false);
  const [reducido, setReducido] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const actualizar = () => setReducido(media.matches);
    actualizar();
    media.addEventListener?.("change", actualizar);
    return () => media.removeEventListener?.("change", actualizar);
  }, []);

  useEffect(() => {
    if (!sugerencia || pausada) {
      setVisible(false);
      return;
    }

    if (
      !puedeMostrarSugerencia(
        sugerencia.id,
        leerUltima(),
        leerVistas(),
      )
    ) {
      setVisible(false);
      return;
    }

    let cancelado = false;
    const aparecer = window.setTimeout(() => {
      if (cancelado) return;
      setVisible(true);
      registrar(sugerencia.id);
    }, ESPERA_MS);

    return () => {
      cancelado = true;
      window.clearTimeout(aparecer);
    };
  }, [sugerencia, pausada]);

  useEffect(() => {
    if (!visible) {
      setListo(false);
      return;
    }
    // Con `prefers-reduced-motion` aparece directo, sin transición.
    if (reducido) {
      setListo(true);
      return;
    }
    const frame = window.requestAnimationFrame(() => setListo(true));
    return () => window.cancelAnimationFrame(frame);
  }, [visible, reducido]);

  useEffect(() => {
    if (!visible || hover) return;
    const ocultar = window.setTimeout(() => setVisible(false), DURACION_MS);
    return () => window.clearTimeout(ocultar);
  }, [visible, hover]);

  if (!sugerencia || !visible) return null;

  const cerrar = () => {
    setVisible(false);
    registrar(sugerencia.id);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed left-1/2 z-30 w-[min(28rem,calc(100vw-1.5rem))] -translate-x-1/2"
      style={{
        bottom: elevada
          ? "calc(5.75rem + env(safe-area-inset-bottom))"
          : "calc(1rem + env(safe-area-inset-bottom))",
      }}
    >
      <div
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        className={cn(
          "pointer-events-auto flex items-center gap-2 rounded-xl border border-line bg-surface/95 px-3 py-2.5 shadow-sheet backdrop-blur transition-opacity duration-200",
          listo ? "opacity-100" : "opacity-0",
        )}
      >
        <p className="min-w-0 flex-1 text-sm leading-snug text-ink">
          {sugerencia.texto}
        </p>
        <button
          type="button"
          onClick={() => {
            onNavegar(sugerencia);
            setVisible(false);
          }}
          className="focus-ring shrink-0 rounded-md bg-ink px-2.5 py-1.5 text-xs font-semibold text-paper transition hover:bg-ink-2"
        >
          Ver
        </button>
        <button
          type="button"
          onClick={cerrar}
          aria-label="Cerrar sugerencia"
          className="focus-ring inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-3 transition hover:bg-surface-2 hover:text-ink"
        >
          <X aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.9} />
        </button>
      </div>
    </div>
  );
}
