import { getSupabaseClient } from "@/lib/supabase/client";
import { getSupabasePublico } from "@/lib/supabase/publico";
import {
  normalizarTextoBusqueda,
  parseBusquedasRadar,
  parseStockQuieto,
  type BusquedaRadar,
  type ProductoStockQuieto,
} from "@/lib/radar";

/**
 * Radar de demanda (Fase 61).
 *
 * - `registrarBusquedaPublica`: sólo cuando la búsqueda no tuvo resultados;
 *   dedupe local de 10 min + freno de 10 min en la base. Sin datos personales.
 * - `consultarRadarBusquedas` / `consultarRadarStockQuieto`: sólo la dueña.
 */

const CLAVE_BUSQUEDA = "pm:catalogo:busqueda:";
const FRENO_MS = 10 * 60 * 1000;

/** Avisa una búsqueda sin resultado (una vez cada 10 min por término). */
export async function registrarBusquedaPublica(
  slug: string | null | undefined,
  texto: string | null | undefined,
  resultados = 0,
): Promise<string | null> {
  if (resultados > 0) return null;
  const negocioSlug = String(slug ?? "").trim();
  const limpio = normalizarTextoBusqueda(texto);
  if (!negocioSlug || !limpio) return null;
  if (typeof window === "undefined") return null;

  const clave = `${CLAVE_BUSQUEDA}${limpio.toLowerCase()}`;
  try {
    const ultimo = Number(window.localStorage.getItem(clave) ?? 0);
    if (Number.isFinite(ultimo) && Date.now() - ultimo < FRENO_MS) return null;
  } catch {
    /* storage bloqueado: seguimos (el freno de la base también aplica) */
  }

  const cliente = getSupabasePublico();
  if (!cliente) return null;

  try {
    const { error } = await cliente.rpc("registrar_busqueda_publica", {
      p_slug: negocioSlug,
      p_texto: limpio,
      p_resultados: 0,
    });
    if (error) return null;
    try {
      window.localStorage.setItem(clave, String(Date.now()));
    } catch {
      /* sin storage */
    }
    return limpio;
  } catch {
    return null;
  }
}

export type ResultadoRadar<T> =
  | { ok: true; items: T }
  | { ok: false; error: string };

export async function consultarRadarBusquedas(): Promise<
  ResultadoRadar<BusquedaRadar[]>
> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };

  try {
    const { data, error } = await cliente.rpc("radar_busquedas", { p_limite: 20 });
    if (error) return { ok: false, error: error.message };
    return { ok: true, items: parseBusquedasRadar(data) };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

export async function consultarRadarStockQuieto(
  dias = 45,
): Promise<ResultadoRadar<ProductoStockQuieto[]>> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };

  try {
    const { data, error } = await cliente.rpc("radar_stock_quieto", {
      p_dias: dias,
      p_limite: 50,
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true, items: parseStockQuieto(data) };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}
