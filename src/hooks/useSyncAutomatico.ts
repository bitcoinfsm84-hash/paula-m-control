"use client";

import { useEffect, useState } from "react";

import type { EstadoSyncAutomatico } from "@/db/syncEngine";

/**
 * Mismo nombre que exporta `syncEngine`. Se declara acá para que este hook no
 * importe el motor en tiempo de ejecución (y pueda testearse sin IndexedDB).
 */
const EVENTO_SYNC_AUTOMATICO = "pm:sync-auto";

/** Estados visuales; no cambian el motor de sincronización. */
export type EstadoSyncVisual =
  | EstadoSyncAutomatico
  | "demorado";

export type EventoEstadoVisual = "subiendo" | "ok" | "idle" | "timeout" | "offline";

/** Transición pura, testeable sin React ni temporizadores. */
export function siguienteEstadoVisual(
  actual: EstadoSyncVisual,
  evento: EventoEstadoVisual,
): EstadoSyncVisual {
  if (evento === "subiendo") return "subiendo";
  if (evento === "ok") return "ok";
  if (evento === "timeout") {
    return actual === "subiendo" ? "demorado" : actual;
  }
  return "idle";
}

/** El watchdog avisa que la sincronización no confirmó en un tiempo razonable. */
export const TIMEOUT_SYNC_MS = 15_000;
const DURACION_OK_MS = 2_000;

/**
 * Estado efímero de la sincronización automática.
 *
 * - `subiendo`: se está empujando la cola.
 * - `ok`: terminó bien; se muestra 2 segundos y vuelve a idle.
 * - `demorado`: no llegó confirmación en TIMEOUT_SYNC_MS.
 *
 * El timeout es sólo visual. No cancela ni altera `syncPendingQueue`: evita que
 * un request de Supabase colgado deje la UI en "Subiendo..." para siempre.
 */
export function useSyncAutomatico(): EstadoSyncVisual {
  const [estado, setEstado] = useState<EstadoSyncVisual>("idle");

  useEffect(() => {
    let temporizador: ReturnType<typeof setTimeout> | undefined;

    const limpiar = () => {
      if (temporizador) {
        clearTimeout(temporizador);
        temporizador = undefined;
      }
    };

    const alCambiar = (evento: Event) => {
      const detalle = (evento as CustomEvent<{ estado?: EstadoSyncAutomatico }>)
        .detail;
      const nuevo = detalle?.estado;
      if (nuevo !== "idle" && nuevo !== "subiendo" && nuevo !== "ok") return;

      limpiar();
      setEstado(nuevo);

      if (nuevo === "subiendo") {
        temporizador = setTimeout(() => {
          setEstado((actual) => siguienteEstadoVisual(actual, "timeout"));
        }, TIMEOUT_SYNC_MS);
      } else if (nuevo === "ok") {
        temporizador = setTimeout(() => {
          setEstado((actual) => siguienteEstadoVisual(actual, "idle"));
        }, DURACION_OK_MS);
      }
    };

    const alCambiarRed = () => {
      limpiar();
      setEstado((actual) => siguienteEstadoVisual(actual, "offline"));
    };

    window.addEventListener(EVENTO_SYNC_AUTOMATICO, alCambiar);
    window.addEventListener("online", alCambiarRed);
    window.addEventListener("offline", alCambiarRed);

    return () => {
      limpiar();
      window.removeEventListener(EVENTO_SYNC_AUTOMATICO, alCambiar);
      window.removeEventListener("online", alCambiarRed);
      window.removeEventListener("offline", alCambiarRed);
    };
  }, []);

  return estado;
}

/**
 * Limpia el estado visual desde un flujo manual (por ejemplo, el botón
 * Sincronizar). No toca la cola ni el motor; sólo avisa a los hooks montados.
 */
export function reiniciarEstadoVisualSync(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(EVENTO_SYNC_AUTOMATICO, {
      detail: { estado: "idle" },
    }),
  );
}
