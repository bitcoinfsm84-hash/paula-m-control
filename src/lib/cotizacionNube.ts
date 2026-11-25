"use client";

import {
  CLAVE_COTIZACION,
  cotizacionFallback,
  guardarCotizacionCache,
  leerCotizacionCache,
  normalizarCotizacion,
  type AlmacenCotizacion,
  type Cotizacion,
} from "./cotizacion";

/**
 * Cotización blue + tasas LATAM para el navegador (Fase 86/87).
 *
 * Orden: caché local (60 min) → `/api/cotizacion` (cacheado en el edge)
 * → fallback estático. Una sola llamada de red por ventana de caché; nunca
 * toca Supabase y nunca lanza.
 */

const ENDPOINT = "/api/cotizacion";
const TIMEOUT_MS = 4000;

let memo: Cotizacion | null = null;
let enVuelo: Promise<Cotizacion> | null = null;

function almacen(): AlmacenCotizacion | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** La cotización está completa (blue y todas las tasas LATAM). */
function completa(cotizacion: Cotizacion): boolean {
  return !cotizacion.stale && !cotizacion.staleTasas;
}

export function cotizacionEnMemoria(): Cotizacion | null {
  return memo;
}

/**
 * Devuelve la cotización vigente. Si la red falla, usa la última buena en
 * memoria o el fallback estático (nunca rechaza).
 */
export async function obtenerCotizacionBlue(): Promise<Cotizacion> {
  if (memo && completa(memo)) return memo;

  const cache = leerCotizacionCache(almacen());
  if (cache && completa(cache)) {
    memo = cache;
    return cache;
  }

  if (enVuelo) return enVuelo;

  enVuelo = (async () => {
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), TIMEOUT_MS);

    try {
      const respuesta = await fetch(ENDPOINT, {
        signal: controlador.signal,
        headers: { Accept: "application/json" },
      });
      if (!respuesta.ok) throw new Error("respuesta no ok");

      const datos = (await respuesta.json()) as unknown;
      const cotizacion = normalizarCotizacion(datos);

      memo = cotizacion;
      if (completa(cotizacion)) {
        guardarCotizacionCache(almacen(), cotizacion);
      }
      return cotizacion;
    } catch {
      memo = memo ?? cotizacionFallback();
      return memo;
    } finally {
      clearTimeout(temporizador);
      enVuelo = null;
    }
  })();

  return enVuelo;
}

/** Solo para tests: limpia memo y caché. */
export function reiniciarCotizacion(): void {
  memo = null;
  enVuelo = null;
  try {
    window.localStorage.removeItem(CLAVE_COTIZACION);
  } catch {
    /* storage bloqueado */
  }
}
