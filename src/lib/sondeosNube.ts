import { getSupabaseClient } from "@/lib/supabase/client";
import { getSupabasePublico } from "@/lib/supabase/publico";
import { guardarCacheRpc, leerCacheRpc } from "@/lib/cacheRpcPublica";
import {
  parseSondeo,
  type SondeoPublico,
} from "@/lib/sondeos";

/**
 * Sondeos de demanda (Fase 64).
 *
 * - Lectura/voto público anónimo (sin PII; el navegador recuerda si ya votó).
 * - Crear/cerrar: sólo la dueña (RPC valida admin).
 */

export type EstadoSondeo =
  | { estado: "ok"; sondeo: SondeoPublico | null }
  | { estado: "no_sql" }
  | { estado: "error"; error: string };

function esFuncionInexistente(error: { message?: string; code?: string }): boolean {
  const mensaje = String(error.message ?? "").toLowerCase();
  return (
    error.code === "PGRST202" ||
    mensaje.includes("could not find the function") ||
    mensaje.includes("does not exist")
  );
}

export async function consultarSondeoActivo(
  slug: string,
): Promise<EstadoSondeo> {
  const clave = `sondeo:${slug}`;
  const cache = leerCacheRpc<EstadoSondeo>(clave);
  if (cache) return cache;
  const estado = await consultarSondeoActivoSinCache(slug);
  if (estado.estado !== "error") guardarCacheRpc(clave, estado);
  return estado;
}

async function consultarSondeoActivoSinCache(
  slug: string,
): Promise<EstadoSondeo> {
  const cliente = getSupabasePublico();
  if (!cliente) return { estado: "no_sql" };

  try {
    const { data, error } = await cliente.rpc("catalogo_sondeo_activo", {
      p_slug: slug,
    });
    if (error) {
      return esFuncionInexistente(error)
        ? { estado: "no_sql" }
        : { estado: "error", error: error.message };
    }
    const fila = Array.isArray(data) ? data[0] : data;
    return { estado: "ok", sondeo: parseSondeo(fila) };
  } catch (fallo) {
    return {
      estado: "error",
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

const CLAVE_VOTO = "pm:sondeo:voto:";
const CLAVE_DISPOSITIVO = "pm:sondeo:dispositivo";

/** Clave local estable para que el servidor pueda deduplicar el voto. */
export function claveDispositivoSondeo(): string {
  if (typeof window === "undefined") return "servidor";
  try {
    const guardada = window.localStorage.getItem(CLAVE_DISPOSITIVO);
    if (guardada) return guardada;
    const nueva =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(CLAVE_DISPOSITIVO, nueva);
    return nueva;
  } catch {
    return "sin-storage";
  }
}

export function votoYaEmitido(sondeoId: string): boolean {
  if (typeof window === "undefined") return true;
  try {
    return Boolean(window.localStorage.getItem(`${CLAVE_VOTO}${sondeoId}`));
  } catch {
    return false;
  }
}

function marcarVoto(sondeoId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${CLAVE_VOTO}${sondeoId}`, "1");
  } catch {
    /* storage bloqueado */
  }
}

/** Vota una opción. Devuelve los votos actualizados. */
export async function votarSondeo(
  sondeoId: string,
  opcion: number,
): Promise<{ ok: boolean; votos?: number[]; error?: string }> {
  if (votoYaEmitido(sondeoId)) {
    return { ok: false, error: "Ya votaste en este sondeo." };
  }
  const cliente = getSupabasePublico();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };

  try {
    const { data, error } = await cliente.rpc("votar_sondeo", {
      p_sondeo_id: sondeoId,
      p_opcion: opcion,
      p_clave: claveDispositivoSondeo(),
    });
    if (error) return { ok: false, error: error.message };

    const fila = data as { votos?: unknown } | null;
    const votos = Array.isArray(fila?.votos)
      ? fila.votos.map((valor) => Math.max(0, Math.trunc(Number(valor) || 0)))
      : [];
    marcarVoto(sondeoId);
    return { ok: true, votos };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

export async function guardarSondeo(datos: {
  id?: string | null;
  negocioId: string;
  pregunta: string;
  opciones: string[];
  activo?: boolean;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };

  try {
    const { data, error } = await cliente.rpc("guardar_sondeo", {
      p_id: datos.id?.trim() || null,
      p_negocio_id: datos.negocioId,
      p_pregunta: datos.pregunta,
      p_opciones: datos.opciones,
      p_activo: datos.activo ?? true,
    });
    if (error) return { ok: false, error: error.message };
    const fila = (data ?? {}) as { id?: unknown };
    return {
      ok: true,
      id: typeof fila.id === "string" ? fila.id : undefined,
    };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

export async function cerrarSondeo(
  id: string,
  negocioId: string,
): Promise<{ ok: boolean; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, error: "Supabase no configurado." };

  try {
    const { error } = await cliente.rpc("cerrar_sondeo", {
      p_id: id,
      p_negocio_id: negocioId,
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}
