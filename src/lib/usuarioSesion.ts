/**
 * Dedupe de la comprobación de usuario de Supabase (`auth.getUser`).
 *
 * `getUser()` siempre pega a la red (valida el JWT contra Auth). AuthGate lo
 * llamaba en cada montaje: con StrictMode, remounts o navegaciones rápidas se
 * convertía en varias llamadas seguidas. Acá se comparte la promesa en vuelo y
 * se cachea el resultado un TTL corto.
 *
 * Es puro: el lector se inyecta, así los tests no necesitan Supabase.
 */

export interface OpcionesUsuarioSesion {
  /** Cuánto vale un resultado ya obtenido (default 60 s). */
  ttlMs?: number;
  /** Tope que se le pasa al lector (default 15 s). */
  timeoutMs?: number;
  /** Reloj inyectable para tests. */
  ahora?: () => number;
}

let memoria: { valor: unknown; vence: number } | null = null;
let enCurso: Promise<unknown> | null = null;

/** Olvida el resultado (logout, cambio de cuenta, tests). */
export function olvidarUsuarioSesion(): void {
  memoria = null;
  enCurso = null;
}

/**
 * Devuelve el usuario con dedupe:
 *  - si hay un resultado vigente, lo reutiliza sin llamar al lector;
 *  - si hay una llamada en vuelo, la comparte;
 *  - si falla, cachea `null` para no reintentar en bucle en la misma ventana.
 */
export function usuarioSesionDedupe<T>(
  leer: (timeoutMs: number) => Promise<T>,
  opciones: OpcionesUsuarioSesion = {},
): Promise<T> {
  const { ttlMs = 60_000, timeoutMs = 15_000, ahora = Date.now } = opciones;

  if (memoria && memoria.vence > ahora()) {
    return Promise.resolve(memoria.valor as T);
  }

  if (enCurso) return enCurso as Promise<T>;

  enCurso = leer(timeoutMs)
    .then((valor) => {
      memoria = { valor, vence: ahora() + ttlMs };
      return valor;
    })
    .catch(() => {
      memoria = { valor: null, vence: ahora() + ttlMs };
      return null as T;
    })
    .finally(() => {
      enCurso = null;
    });

  return enCurso as Promise<T>;
}
