import { NextResponse } from "next/server";

import {
  COTIZACION_TTL_MS,
  cotizacionFallback,
  normalizarCotizacion,
} from "@/lib/cotizacion";

/**
 * Cotización del dólar blue para ARS (Fase 86).
 *
 * Proxy a una fuente pública fija (dolarapi.com) para evitar CORS y claves.
 * Sin oráculos ni URLs arbitrarias: el host está hardcodeado (sin SSRF).
 *
 * Control de Egress:
 * - `revalidate: 900` cachea la respuesta 15 min en el edge.
 * - Si la fuente falla, responde 200 con el fallback y `s-maxage=300` para no
 *   golpearla en cada request.
 * - El cliente además cachea 30 min en localStorage.
 */

const FUENTE = "https://dolarapi.com/v1/dolares/blue";
const REVALIDATE_SEGUNDOS = 900;
const TIMEOUT_MS = 2500;

interface RespuestaDolarApi {
  compra?: unknown;
  venta?: unknown;
  fechaActualizacion?: unknown;
}

export async function GET() {
  try {
    const respuesta = await fetch(FUENTE, {
      headers: { Accept: "application/json", "User-Agent": "PaulaMControl/1.0" },
      next: { revalidate: REVALIDATE_SEGUNDOS },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!respuesta.ok) throw new Error("fuente no disponible");

    const datos = (await respuesta.json()) as RespuestaDolarApi;
    const cotizacion = normalizarCotizacion({
      arsPorUsd: datos.venta ?? datos.compra,
      fuente: "dolarapi",
      actualizadoEn:
        typeof datos.fechaActualizacion === "string"
          ? datos.fechaActualizacion
          : null,
    });

    if (cotizacion.stale) throw new Error("cotización inválida");

    return NextResponse.json(
      {
        ok: true,
        arsPorUsd: cotizacion.arsPorUsd,
        fuente: cotizacion.fuente,
        actualizadoEn: cotizacion.actualizadoEn,
        stale: false,
      },
      {
        headers: {
          // TTL del edge; el cliente refresca antes por localStorage.
          "Cache-Control": `public, max-age=300, s-maxage=${REVALIDATE_SEGUNDOS}, stale-while-revalidate=60`,
          "X-Cotizacion-TTL": String(COTIZACION_TTL_MS),
        },
      },
    );
  } catch {
    const fallback = cotizacionFallback();
    return NextResponse.json(
      {
        ok: false,
        arsPorUsd: fallback.arsPorUsd,
        fuente: fallback.fuente,
        actualizadoEn: null,
        stale: true,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, max-age=120, s-maxage=300",
        },
      },
    );
  }
}
