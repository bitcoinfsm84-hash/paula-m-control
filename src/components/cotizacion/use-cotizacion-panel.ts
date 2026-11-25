"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";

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
 * Cotización del panel de Superadmin (Fase 89) con **estado compartido**.
 *
 * Todas las tarjetas de `/superadmin/ingresos` (Cotizaciones, Planes y Plazos)
 * leen el mismo store: al actualizar la cotización o quitar la simulación, las
 * tres se re-renderizan juntas. Sin polling ni consultas extra: el endpoint
 * queda cacheado en el edge y el navegador en `localStorage`.
 */

const oyentes = new Set<() => void>();

interface EstadoPanel {
  original: Cotizacion;
  override: number | null;
  cargando: boolean;
  actualizando: boolean;
}

let estado: EstadoPanel = {
  original: cotizacionFallback(),
  override: null,
  cargando: true,
  actualizando: false,
};

let iniciado = false;

function emitir(siguiente: Partial<EstadoPanel>): void {
  estado = { ...estado, ...siguiente };
  for (const oyente of oyentes) oyente();
}

function suscribir(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

function instantanea(): EstadoPanel {
  return estado;
}

function instantaneaServidor(): EstadoPanel {
  return estado;
}

async function cargar(forzar: boolean): Promise<void> {
  emitir(forzar ? { actualizando: true } : { cargando: true });
  try {
    const siguiente = await obtenerCotizacionBlue({ forzar });
    emitir({
      original: siguiente,
      cargando: false,
      actualizando: false,
    });
  } catch {
    emitir({ cargando: false, actualizando: false });
  }
}

function iniciar(): void {
  if (iniciado) return;
  iniciado = true;
  emitir({ override: leerOverrideBlue() });
  void cargar(false);
}

function actualizar(): Promise<void> {
  return cargar(true);
}

function simular(valor: number | null): void {
  const guardado = guardarOverrideBlue(valor);
  emitir({ override: guardado });
}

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
  const actual = useSyncExternalStore(
    suscribir,
    instantanea,
    instantaneaServidor,
  );

  useEffect(() => {
    iniciar();
  }, []);

  const cotizacion = useMemo<Cotizacion>(() => {
    if (actual.override === null) return actual.original;
    return {
      ...actual.original,
      arsPorUsd: actual.override,
      fuente: "simulado",
      stale: false,
    };
  }, [actual.original, actual.override]);

  const tasas = useMemo<TasasConversion>(
    () => ({
      arsPorUsd: cotizacion.arsPorUsd,
      unidadesPorUsd: cotizacion.tasas,
    }),
    [cotizacion.arsPorUsd, cotizacion.tasas],
  );

  return {
    cotizacion,
    original: actual.original,
    tasas,
    override: actual.override,
    simulado: actual.override !== null,
    cargando: actual.cargando,
    actualizando: actual.actualizando,
    actualizar,
    simular,
  };
}
