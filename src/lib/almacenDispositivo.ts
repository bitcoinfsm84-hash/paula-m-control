/**
 * Acceso seguro al almacenamiento del dispositivo (anti-ráfagas).
 *
 * En SSR no hay `window`; en modo privado `localStorage` puede lanzar al leer o
 * escribir. Todas las guardas caen a "sin almacenamiento" en vez de romper, y
 * los tests pueden inyectar un almacén falso.
 */

export interface Almacen {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem(clave: string): void;
}

/** `localStorage` si existe y responde; `null` en SSR o si está bloqueado. */
export function almacenDispositivo(): Almacen | null {
  if (typeof window === "undefined") return null;
  try {
    const almacen = window.localStorage;
    // Sonda barata: en algunos navegadores privados el acceso lanza.
    const sonda = "__pm_sonda__";
    almacen.setItem(sonda, "1");
    almacen.removeItem(sonda);
    return almacen;
  } catch {
    return null;
  }
}
