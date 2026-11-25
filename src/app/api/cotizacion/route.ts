import { NextResponse } from "next/server";

import {
  COTIZACION_TTL_MS,
  MONEDAS_TASAS,
  cotizacionFallback,
  normalizarCotizacion,
  normalizarTasas,
} from "@/lib/cotizacion";
import type { Moneda } from "@/lib/monedas";

/**
 * Cotización blue + tasas LATAM (Fase 86/87).
 *
 * - Blue de ARS: dolarapi.com (misma fuente que la Fase 86).
 * - Tasas LATAM: open.er-api.com (primaria) y jsDelivr (respaldo), siempre
 *   expresadas como unidades por 1 USD.
 * - Hosts fijos (sin SSRF ni URLs arbitrarias).
 *
 * Control de Egress/Disk IO:
 * - `revalidate: 3600` cachea cada upstream 1 hora en el edge.
 * - Esta ruta se pide una vez cada 60 min por navegador (localStorage).
 * - Si una fuente falla, se usa la otra; si fallan ambas, fallback estático.
 * - No toca Supabase ni escribe en disco.
 */

const FUENTE_BLUE = "https://dolarapi.com/v1/dolares/blue";
const FUENTE_TASAS = "https://open.er-api.com/v6/latest/USD";
const FUENTE_TASAS_RESPALDO =
  "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json";
const REVALIDATE_SEGUNDOS = 3600;
const TIMEOUT_MS = 2500;

interface RespuestaDolarApi {
  compra?: unknown;
  venta?: unknown;
  fechaActualizacion?: unknown;
}

interface RespuestaErApi {
  result?: unknown;
  rates?: unknown;
  time_last_update_utc?: unknown;
}

interface RespuestaJsDelivr {
  date?: unknown;
  usd?: unknown;
}

async function leerBlue(): Promise<{
  arsPorUsd: number;
  actualizadoEn: string | null;
} | null> {
  try {
    const respuesta = await fetch(FUENTE_BLUE, {
      headers: { Accept: "application/json", "User-Agent": "PaulaMControl/1.0" },
      next: { revalidate: REVALIDATE_SEGUNDOS },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!respuesta.ok) return null;

    const datos = (await respuesta.json()) as RespuestaDolarApi;
    const venta = Number(datos.venta ?? datos.compra);
    if (!Number.isFinite(venta) || venta <= 0) return null;

    return {
      arsPorUsd: venta,
      actualizadoEn:
        typeof datos.fechaActualizacion === "string"
          ? datos.fechaActualizacion
          : null,
    };
  } catch {
    return null;
  }
}

async function leerTasas(): Promise<{
  tasas: Partial<Record<Moneda, number>>;
  fuente: string;
  actualizadoEn: string | null;
} | null> {
  // Primaria: open.er-api (incluye MXN, CLP, COP, UYU, PEN y BRL).
  try {
    const respuesta = await fetch(FUENTE_TASAS, {
      headers: { Accept: "application/json", "User-Agent": "PaulaMControl/1.0" },
      next: { revalidate: REVALIDATE_SEGUNDOS },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (respuesta.ok) {
      const datos = (await respuesta.json()) as RespuestaErApi;
      const tasas = normalizarTasas(datos.rates);
      if (Object.keys(tasas).length > 0) {
        return {
          tasas,
          fuente: "open.er-api",
          actualizadoEn:
            typeof datos.time_last_update_utc === "string"
              ? datos.time_last_update_utc
              : null,
        };
      }
    }
  } catch {
    /* sigue con el respaldo */
  }

  // Respaldo: CDN de jsDelivr (actualización diaria, sin key).
  try {
    const respuesta = await fetch(FUENTE_TASAS_RESPALDO, {
      headers: { Accept: "application/json", "User-Agent": "PaulaMControl/1.0" },
      next: { revalidate: REVALIDATE_SEGUNDOS },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!respuesta.ok) return null;

    const datos = (await respuesta.json()) as RespuestaJsDelivr;
    const tasas = normalizarTasas(datos.usd);
    if (Object.keys(tasas).length === 0) return null;

    return {
      tasas,
      fuente: "jsdelivr",
      actualizadoEn: typeof datos.date === "string" ? datos.date : null,
    };
  } catch {
    return null;
  }
}

export async function GET() {
  const [blue, tasas] = await Promise.all([leerBlue(), leerTasas()]);
  const fallback = cotizacionFallback();

  const cotizacion = normalizarCotizacion({
    arsPorUsd: blue?.arsPorUsd ?? fallback.arsPorUsd,
    tasas: tasas?.tasas ?? {},
    fuente: blue ? "dolarapi" : "fallback",
    fuenteTasas: tasas?.fuente ?? "fallback",
    actualizadoEn: blue?.actualizadoEn ?? null,
    actualizadoTasasEn: tasas?.actualizadoEn ?? null,
    stale: !blue,
    staleTasas:
      !tasas || MONEDAS_TASAS.some((moneda) => tasas.tasas[moneda] == null),
  });

  const ok = Boolean(blue) || Boolean(tasas);

  return NextResponse.json(
    { ok, ...cotizacion },
    {
      headers: {
        "Cache-Control": ok
          ? `public, max-age=600, s-maxage=${REVALIDATE_SEGUNDOS}, stale-while-revalidate=300`
          : // Fase 91: el fallback se cachea poco para que el reintento de la
            // landing no quede pegado en $1.000 durante 5 minutos.
            "public, max-age=30, s-maxage=60, stale-while-revalidate=30",
        "X-Cotizacion-TTL": String(COTIZACION_TTL_MS),
      },
    },
  );
}
