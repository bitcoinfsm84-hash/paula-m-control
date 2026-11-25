"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  cotizacionFallback,
  type Cotizacion,
} from "@/lib/cotizacion";
import {
  cotizacionEnMemoria,
  obtenerCotizacionBlue,
} from "@/lib/cotizacionNube";

/**
 * Hook de la cotización blue + tasas LATAM (Fase 86/87).
 *
 * Arranca con el fallback (mismo valor en servidor y cliente, sin mismatch de
 * hidratación) y actualiza después de montar. La caché de 60 min vive en
 * `localStorage` y el edge cachea la respuesta: no suma Egress por visita.
 *
 * Fase 91: un fallback (`stale`) **no se memoiza** ni se da por bueno. El hook
 * ignora las cotizaciones vencidas de memoria, reintenta al volver a la pestaña
 * y expone `reintentar()` para el botón de la landing.
 */
export function useCotizacionBlue(): {
  cotizacion: Cotizacion;
  cargando: boolean;
  reintentar: () => Promise<void>;
} {
  const [cotizacion, setCotizacion] = useState<Cotizacion>(() =>
    cotizacionFallback(),
  );
  const [cargando, setCargando] = useState(true);
  const actualRef = useRef(cotizacion);

  useEffect(() => {
    actualRef.current = cotizacion;
  }, [cotizacion]);

  const cargar = useCallback(async (forzar: boolean) => {
    setCargando(true);
    try {
      const siguiente = await obtenerCotizacionBlue(
        forzar ? { forzar: true } : {},
      );
      setCotizacion(siguiente);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    const enMemoria = cotizacionEnMemoria();
    if (enMemoria && !enMemoria.stale) {
      setCotizacion(enMemoria);
      setCargando(false);
      return;
    }
    void cargar(false);
  }, [cargar]);

  // Si la pestaña vuelve al frente con cotización caída, probamos de nuevo.
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState !== "visible") return;
      if (!actualRef.current.stale) return;
      void cargar(false);
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [cargar]);

  const reintentar = useCallback(() => cargar(true), [cargar]);

  return { cotizacion, cargando, reintentar };
}
