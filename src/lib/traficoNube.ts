import { getSupabaseClient } from "@/lib/supabase/client";
import { getSupabasePublico } from "@/lib/supabase/publico";
import {
  parseTraficoAdmin,
  parseTraficoSuperadmin,
  type DiasTrafico,
  type EventoTrafico,
  type TraficoAdmin,
  type TraficoSuperadmin,
} from "./trafico";
import {
  almacenSesion,
  claveVisita,
  claveVista,
  marcarRegistrado,
  permiteRegistrar,
} from "./traficoLocal";

/**
 * Tráfico del catálogo (Fase 83).
 *
 * - `registrarEventoCatalogo`: escritura anónima y silenciosa; dedupe local de
 *   visita/vista (6 h) para no inflar Disk IO. Nunca lanza ni bloquea la UI.
 * - `consultarTraficoAdmin` / `consultarTraficoSuperadmin`: una sola RPC por
 *   apertura de panel, con los contadores ya agregados.
 *
 * Si la Fase 83 no está aplicada, las lecturas devuelven `sinSql` y la UI
 * oculta el bloque.
 */

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ResultadoTrafico<T> =
  | { ok: true; trafico: T }
  | { ok: false; error: string; sinSql?: boolean };

function esFaltaSql(mensaje: string): boolean {
  return /PGRST202|42883|does not exist|schema cache|could not find the function|function .* not found/i.test(
    mensaje,
  );
}

function diasValidos(dias: DiasTrafico | number): number {
  const n = Number(dias);
  if (!Number.isFinite(n)) return 30;
  return Math.min(365, Math.max(1, Math.trunc(n)));
}

/**
 * Registra visita, vista o clic del catálogo. Sin datos personales.
 *
 * Devuelve `true` si se envió el evento; `false` si se deduplicó localmente o
 * si no hay Supabase. Los errores de red se ignoran a propósito.
 */
export async function registrarEventoCatalogo(
  slug: string | null | undefined,
  evento: EventoTrafico,
  productoId?: string | null,
): Promise<boolean> {
  if (typeof window === "undefined") return false;

  const negocioSlug = String(slug ?? "").trim();
  if (!negocioSlug) return false;

  const producto = String(productoId ?? "").trim();
  if (evento === "vista" && !UUID.test(producto)) return false;

  const almacen = almacenSesion();
  const clave =
    evento === "visita"
      ? claveVisita(negocioSlug)
      : evento === "vista"
        ? claveVista(producto)
        : null;

  if (clave && !permiteRegistrar(almacen, clave)) return false;

  const cliente = getSupabasePublico();
  if (!cliente) return false;

  try {
    const { error } = await cliente.rpc("registrar_evento_catalogo", {
      p_slug: negocioSlug,
      p_evento: evento,
      p_producto_id: evento === "vista" ? producto : UUID.test(producto) ? producto : null,
    });
    if (error) return false;
    if (clave) marcarRegistrado(almacen, clave);
    return true;
  } catch {
    return false;
  }
}

export async function consultarTraficoAdmin(
  dias: DiasTrafico | number = 30,
): Promise<ResultadoTrafico<TraficoAdmin>> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };

  try {
    const { data, error } = await cliente.rpc("trafico_catalogo_admin", {
      p_dias: diasValidos(dias),
    });
    if (error) {
      return {
        ok: false,
        sinSql: esFaltaSql(error.message),
        error: esFaltaSql(error.message)
          ? "Falta aplicar el SQL de la Fase 83 para ver el tráfico."
          : error.message,
      };
    }
    const trafico = parseTraficoAdmin(data);
    if (!trafico) {
      return { ok: false, error: "No pudimos leer el tráfico del catálogo." };
    }
    return { ok: true, trafico };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

export async function consultarTraficoSuperadmin(
  dias: DiasTrafico | number = 30,
): Promise<ResultadoTrafico<TraficoSuperadmin>> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };

  try {
    const { data, error } = await cliente.rpc("admin_trafico_saas", {
      p_dias: diasValidos(dias),
    });
    if (error) {
      return {
        ok: false,
        sinSql: esFaltaSql(error.message),
        error: esFaltaSql(error.message)
          ? "Falta aplicar el SQL de la Fase 83 para ver el tráfico."
          : error.message,
      };
    }
    const trafico = parseTraficoSuperadmin(data);
    if (!trafico) {
      return { ok: false, error: "No pudimos leer el tráfico global." };
    }
    return { ok: true, trafico };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}
