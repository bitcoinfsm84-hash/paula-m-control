"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  cotizacionFallback,
  type Cotizacion,
} from "@/lib/cotizacion";
import { obtenerCotizacionBlue } from "@/lib/cotizacionNube";
import type { TasasConversion } from "@/lib/monedas";
import {
  guardarOverrideBlue,
  leerOverrideBlue,
} from "@/lib/cotizacionOverride";

/**
 * Cotización para el panel de Superadmin (Fase 89).
 *
 * A diferencia de `useCotizacionBlue`, este hook:
 * - permite **forzar** la actualización (1 request manual),
 * - aplica la **simulación** del blue guardada en `localStorage`,
 * - expone las `tasas` listas para convertir y si hay simulación activa.
 *
 * No toca Supabase: todo pasa por `/api/cotizacion` (cacheado en el edge).
 */
export interface CotizacionPanel {
  /** Cotización efectiva (con la simulación aplicada, si hay). */
  cotizacion: Cotizacion;
  /** Cotización real, sin simulación. */
  original: Cotizacion;
  tasas: TasasConversion;
  /** Blue simulado o `null`. */
  override: number | null;
  /** `true` cuando la simulación está activa. */
  simulado: boolean;
  cargando: boolean;
  actualizando: boolean;
  /** Vuelve a pedir la cotización salteando memo y caché local. */
  actualizar: () => Promise<void>;
  /** Activa o quita la simulación del blue. */
  simular: (valor: number | null) => void;
}

export function useCotizacionPanel(): CotizacionPanel {
  const [original, setOriginal] = useState<Cotizacion>(() => cotizacionFallback());
  const [override, setOverride] = useState<number | null>(null);
  const [cargando, setCargando] = useState(true);
  const [actualizando, setActualizando] = useState(false);

  useEffect(() => {
    setOverride(leerOverrideBlue());
  }, []);

  useEffect(() => {
    let activo = true;
    void obtenerCotizacionBlue().then((siguiente) => {
      if (!activo) return;
      setOriginal(siguiente);
      setCargando(false);
    });
    return () => {
      activo = false;
    };
  }, []);

  const actualizar = useCallback(async () => {
    setActualizando(true);
    try {
      const siguiente = await obtenerCotizacionBlue({ forzar: true });
      setOriginal(siguiente);
    } finally {
      setActualizando(false);
      setCargando(false);
    }
  }, []);

  const simular = useCallback((valor: number | null) => {
    setOverride(guardarOverrideBlue(valor));
  }, []);

  const cotizacion = useMemo<Cotizacion>(() => {
    if (override === null) return original;
    return {
      ...original,
      arsPorUsd: override,
      fuente: "simulado",
      stale: false,
    };
  }, [original, override]);

  const tasas = useMemo<TasasConversion>(
    () => ({
      arsPorUsd: cotizacion.arsPorUsd,
      unidadesPorUsd: cotizacion.tasas,
    }),
    [cotizacion.arsPorUsd, cotizacion.tasas],
  );

  return {
    cotizacion,
    original,
    tasas,
    override,
    simulado: override !== null,
    cargando,
    actualizando,
    actualizar,
    simular,
  };
}
