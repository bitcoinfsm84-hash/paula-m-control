/**
 * Caché corta para las RPC públicas auxiliares del catálogo.
 *
 * Además de la ventana fresca (90 s), conserva una copia de emergencia de
 * 10 minutos. Esa copia sólo debe usarse cuando Supabase falla o hace timeout,
 * nunca para decisiones de escritura.
 */
export const TTL_RPC_PUBLICA_MS = 90_000;
export const TTL_EMERGENCIA_RPC_MS = 10 * 60_000;
export const TIMEOUT_LECTURA_PUBLICA_MS = 5_000;
const MAX_ENTRADAS = 80;

interface EntradaCache {
  expiraEn: number;
  emergenciaEn: number;
  valor: unknown;
}

const cache = new Map<string, EntradaCache>();

function normalizarClave(clave: string): string {
  return String(clave ?? "").trim().toLowerCase();
}

export function leerCacheRpc<T>(
  clave: string,
  ahora: number = Date.now(),
): T | null {
  const id = normalizarClave(clave);
  if (!id) return null;
  const entrada = cache.get(id);
  if (!entrada) return null;
  if (entrada.expiraEn <= ahora) {
    if (entrada.emergenciaEn <= ahora) cache.delete(id);
    return null;
  }
  return entrada.valor as T;
}

/** Copia vencida que sólo se consulta ante un fallo de Supabase. */
export function leerCacheRpcEmergencia<T>(
  clave: string,
  ahora: number = Date.now(),
): T | null {
  const id = normalizarClave(clave);
  if (!id) return null;
  const entrada = cache.get(id);
  if (!entrada) return null;
  if (entrada.emergenciaEn <= ahora) {
    cache.delete(id);
    return null;
  }
  return entrada.valor as T;
}

export function guardarCacheRpc<T>(
  clave: string,
  valor: T,
  ahora: number = Date.now(),
): void {
  const id = normalizarClave(clave);
  if (!id) return;
  cache.set(id, {
    expiraEn: ahora + TTL_RPC_PUBLICA_MS,
    emergenciaEn: ahora + TTL_EMERGENCIA_RPC_MS,
    valor,
  });

  while (cache.size > MAX_ENTRADAS) {
    const primera = cache.keys().next().value;
    if (primera == null) break;
    cache.delete(primera);
  }
}

/** Evita que una RPC pública quede esperando indefinidamente. */
export async function conTimeoutPublico<T>(
  promesa: PromiseLike<T>,
  ms: number = TIMEOUT_LECTURA_PUBLICA_MS,
): Promise<T> {
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promesa),
      new Promise<never>((_, rechazar) => {
        temporizador = setTimeout(
          () => rechazar(new Error("La consulta pública tardó demasiado.")),
          ms,
        );
      }),
    ]);
  } finally {
    if (temporizador) clearTimeout(temporizador);
  }
}

/**
 * Ejecuta una lectura pública con caché fresca, timeout y copia de emergencia.
 * Sólo debe usarse para lecturas: nunca para escrituras.
 */
export async function conRespaldoPublico<T extends { estado: string }>(
  clave: string,
  cargar: () => Promise<T>,
  crearError: (mensaje: string) => T,
): Promise<T> {
  const fresca = leerCacheRpc<T>(clave);
  if (fresca) return fresca;

  try {
    const estado = await conTimeoutPublico(cargar());
    if (estado.estado !== "error") {
      guardarCacheRpc(clave, estado);
      return estado;
    }
    const emergencia = leerCacheRpcEmergencia<T>(clave);
    return emergencia ?? estado;
  } catch (fallo) {
    const emergencia = leerCacheRpcEmergencia<T>(clave);
    if (emergencia) return emergencia;
    return crearError(
      fallo instanceof Error ? fallo.message : "Error de red.",
    );
  }
}

export function limpiarCacheRpcPublica(): void {
  cache.clear();
}
