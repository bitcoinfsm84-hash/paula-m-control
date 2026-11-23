/**
 * Caché corta para las RPC públicas auxiliares del catálogo.
 *
 * En una visita al catálogo se consultan combos, promos, sondeos, testeos y
 * favoritos. Son datos públicos y cambian poco; cachearlos 90 s evita repetir
 * esas RPC por cada visitante y reduce Disk IO/Egress.
 *
 * Es memoria por instancia del servidor (o por pestaña en el navegador). No
 * sustituye un CDN, pero corta la amplificación más común.
 */
export const TTL_RPC_PUBLICA_MS = 90_000;
const MAX_ENTRADAS = 80;

interface EntradaCache {
  expiraEn: number;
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
    valor,
  });

  // Poda simple: las claves más viejas primero (Map conserva orden de inserción).
  while (cache.size > MAX_ENTRADAS) {
    const primera = cache.keys().next().value;
    if (primera == null) break;
    cache.delete(primera);
  }
}

export function limpiarCacheRpcPublica(): void {
  cache.clear();
}
