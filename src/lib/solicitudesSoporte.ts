/**
 * Dedupe compartido de `mis_solicitudes_soporte` (anti-ráfaga).
 *
 * La campana se monta en el header móvil y en el riel de escritorio: eran **dos
 * instancias**, cada una con su `setInterval(30 s)`, lo que daba exactamente
 * **4 POST por minuto** a `/rest/v1/rpc/mis_solicitudes_soporte`.
 *
 * Acá vive una caché con TTL corto y una promesa compartida: sin importar
 * cuántas campanas estén montadas, hay como máximo una consulta en vuelo y una
 * cada `ttlMs`. No hay temporizadores propios: cada componente pide al abrir,
 * al volver a la pestaña o al enfocar.
 *
 * Es puro: el lector se inyecta, así los tests no necesitan Supabase.
 */

export interface ResultadoSolicitudes<T> {
  ok: boolean;
  solicitudes: T[];
  error?: string;
}

export interface ResultadoDedupe<T> extends ResultadoSolicitudes<T> {
  /** `true` si se sirvió de caché o de una consulta ya en vuelo. */
  desdeCache: boolean;
}

export interface OpcionesDedupeSolicitudes {
  /** Vida de la caché (default 60 s). */
  ttlMs?: number;
  /** Reloj inyectable para tests. */
  ahora?: () => number;
  /** Ignora la caché y consulta de nuevo (sigue compartiendo la promesa). */
  forzar?: boolean;
}

interface CacheSolicitudes {
  datos: unknown[];
  ts: number;
}

let cache: CacheSolicitudes | null = null;
let enCurso: Promise<ResultadoSolicitudes<unknown>> | null = null;
const oyentes = new Set<(solicitudes: unknown[]) => void>();

/**
 * Consulta deduplicada.
 *
 * - Si la caché está vigente y no se fuerza, no hay red.
 * - Si ya hay una consulta en vuelo, se comparte (dos campanas = un POST).
 * - Si falla, devuelve la última lista buena y no rompe la UI.
 */
export async function solicitudesSoporteDedupe<T>(
  leer: () => Promise<ResultadoSolicitudes<T>>,
  opciones: OpcionesDedupeSolicitudes = {},
): Promise<ResultadoDedupe<T>> {
  const { ttlMs = 60_000, ahora = Date.now, forzar = false } = opciones;

  if (!forzar && cache && ahora() - cache.ts < ttlMs) {
    return { ok: true, solicitudes: cache.datos as T[], desdeCache: true };
  }

  if (enCurso) {
    const compartido = (await enCurso) as ResultadoSolicitudes<T>;
    return { ...compartido, desdeCache: true };
  }

  const consulta = (async (): Promise<ResultadoSolicitudes<unknown>> => {
    try {
      const resultado = await leer();
      if (!resultado.ok) {
        return {
          ok: false,
          solicitudes: cache?.datos ?? [],
          error: resultado.error,
        };
      }

      cache = { datos: resultado.solicitudes as unknown[], ts: ahora() };
      for (const oyente of oyentes) {
        oyente(resultado.solicitudes as unknown[]);
      }
      return { ok: true, solicitudes: resultado.solicitudes as unknown[] };
    } catch (fallo) {
      return {
        ok: false,
        solicitudes: cache?.datos ?? [],
        error:
          fallo instanceof Error
            ? fallo.message
            : "Error al leer solicitudes.",
      };
    }
  })();

  enCurso = consulta;
  try {
    const resultado = (await consulta) as ResultadoSolicitudes<T>;
    return { ...resultado, desdeCache: false };
  } finally {
    enCurso = null;
  }
}

/** Avisa a todas las campanas montadas cuando llega una lista nueva. */
export function escucharSolicitudesSoporte<T>(
  oyente: (solicitudes: T[]) => void,
): () => void {
  const envuelto = oyente as (solicitudes: unknown[]) => void;
  oyentes.add(envuelto);
  return () => {
    oyentes.delete(envuelto);
  };
}

/** Limpia caché y oyentes (logout o tests). */
export function olvidarSolicitudesSoporte(): void {
  cache = null;
  enCurso = null;
  oyentes.clear();
}
