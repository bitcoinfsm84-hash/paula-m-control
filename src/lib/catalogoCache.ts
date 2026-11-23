import type { CatalogoPublico } from "./catalogo.ts";

/**
 * Caché corta del catálogo público.
 *
 * - En el servidor reduce llamadas repetidas a Supabase durante la ventana TTL.
 * - En el navegador se espeja en localStorage para reutilizar el último catálogo
 *   válido y evitar descargas innecesarias.
 * - Nunca es indefinida: precios, stock y disponibilidad se refrescan al vencer.
 */
export const CLAVE_CATALOGO_CACHE = "pm:catalogo:publico:v1";
export const VERSION_CACHE_CATALOGO = 1;
export const TTL_CATALOGO_MS = 90_000;
const MAX_ENTRADAS = 4;

export interface EntradaCatalogoCache {
  version: number;
  actualizadoEn: string;
  expiraEn: number;
  datos: CatalogoPublico;
}

export type AlmacenCatalogoCache = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem"
>;

const memoria = new Map<string, EntradaCatalogoCache>();

function almacenar(
  almacen?: AlmacenCatalogoCache | null,
): AlmacenCatalogoCache | null {
  if (almacen) return almacen;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function vigente(entrada: EntradaCatalogoCache, ahora: number): boolean {
  return (
    entrada.version === VERSION_CACHE_CATALOGO &&
    Number.isFinite(entrada.expiraEn) &&
    entrada.expiraEn > ahora &&
    Boolean(entrada.datos?.negocio?.slug)
  );
}

export function leerCatalogoCache(
  slug: string,
  ahora: number = Date.now(),
  almacen?: AlmacenCatalogoCache | null,
): CatalogoPublico | null {
  const clave = String(slug ?? "").trim().toLowerCase();
  if (!clave) return null;

  const enMemoria = memoria.get(clave);
  if (enMemoria) {
    if (vigente(enMemoria, ahora)) return enMemoria.datos;
    memoria.delete(clave);
  }

  const store = almacenar(almacen);
  if (!store) return null;
  try {
    const bruto = store.getItem(CLAVE_CATALOGO_CACHE);
    if (!bruto) return null;
    const entradas = JSON.parse(bruto) as Record<string, EntradaCatalogoCache>;
    const entrada = entradas?.[clave];
    if (!entrada || !vigente(entrada, ahora)) {
      if (entrada) {
        delete entradas[clave];
        store.setItem(CLAVE_CATALOGO_CACHE, JSON.stringify(entradas));
      }
      return null;
    }
    memoria.set(clave, entrada);
    return entrada.datos;
  } catch {
    return null;
  }
}

export function guardarCatalogoCache(
  slug: string,
  datos: CatalogoPublico,
  ahora: number = Date.now(),
  almacen?: AlmacenCatalogoCache | null,
): EntradaCatalogoCache | null {
  const clave = String(slug ?? "").trim().toLowerCase();
  if (!clave || !datos?.negocio?.slug) return null;

  const entrada: EntradaCatalogoCache = {
    version: VERSION_CACHE_CATALOGO,
    actualizadoEn: new Date(ahora).toISOString(),
    expiraEn: ahora + TTL_CATALOGO_MS,
    datos,
  };
  memoria.set(clave, entrada);

  // La memoria del servidor también se poda para no crecer sin límite.
  while (memoria.size > MAX_ENTRADAS) {
    const primera = memoria.keys().next().value;
    if (primera == null) break;
    memoria.delete(primera);
  }

  const store = almacenar(almacen);
  if (store) {
    try {
      const entradas = JSON.parse(
        store.getItem(CLAVE_CATALOGO_CACHE) ?? "{}",
      ) as Record<string, EntradaCatalogoCache>;
      entradas[clave] = entrada;
      const ordenadas = Object.entries(entradas)
        .sort((a, b) => b[1].expiraEn - a[1].expiraEn)
        .slice(0, MAX_ENTRADAS);
      store.setItem(CLAVE_CATALOGO_CACHE, JSON.stringify(Object.fromEntries(ordenadas)));
    } catch {
      /* storage bloqueado o lleno */
    }
  }

  return entrada;
}

export function borrarCatalogoCache(
  slug?: string | null,
  almacen?: AlmacenCatalogoCache | null,
): void {
  const clave = String(slug ?? "").trim().toLowerCase();
  if (clave) {
    memoria.delete(clave);
  } else {
    memoria.clear();
  }

  const store = almacenar(almacen);
  if (!store) return;
  try {
    if (!clave) {
      store.removeItem(CLAVE_CATALOGO_CACHE);
      return;
    }
    const entradas = JSON.parse(
      store.getItem(CLAVE_CATALOGO_CACHE) ?? "{}",
    ) as Record<string, EntradaCatalogoCache>;
    delete entradas[clave];
    store.setItem(CLAVE_CATALOGO_CACHE, JSON.stringify(entradas));
  } catch {
    /* sin storage */
  }
}

export function limpiarMemoriaCatalogoCache(): void {
  memoria.clear();
}
