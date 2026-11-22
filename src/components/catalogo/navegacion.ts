/**
 * Navegación interna del catálogo.
 *
 * Los ids son el contrato entre los accesos rápidos y las secciones: si una
 * sección cambia de id, el test falla antes de que el botón quede muerto.
 */

export const SECCIONES_CATALOGO = {
  combos: "combos",
  intereses: "intereses-comprador",
  productos: "productos",
  sondeo: "sondeo",
} as const;

export type ComportamientoScroll = "auto" | "smooth";

/** Respeta `prefers-reduced-motion` también en los saltos programáticos. */
export function comportamientoScroll(prefiereReducir: boolean): ComportamientoScroll {
  return prefiereReducir ? "auto" : "smooth";
}

/** Id del buscador de la vidriera, compartido por el acceso rápido y los tests. */
export const ID_BUSCADOR_CATALOGO = "buscador-catalogo";

/** Texto único del buscador principal (sin SKU). */
export const PLACEHOLDER_BUSQUEDA_CATALOGO =
  "Buscar por nombre o categoría...";

/** El botón flotante abre el panel de intereses, no hace scroll al input. */
export const ACCION_BOTON_BUSCAR = "abrir-intereses";

/** El acceso rápido aparece después de bajar un poco; antes no suma ruido. */
export function mostrarBuscadorRapido(scrollY: number): boolean {
  return Number.isFinite(scrollY) && scrollY > 480;
}

export type DestinoVolver = { accion: "back" } | { accion: "push"; href: string };

/**
 * Vuelve a la posición del listado usando el historial cuando existe. Si la
 * ficha se abrió desde WhatsApp/directo, cae al catálogo.
 */
export function destinoVolverCatalogo(
  historyLength: number,
  fallbackHref: string,
): DestinoVolver {
  if (Number.isFinite(historyLength) && historyLength > 1) {
    return { accion: "back" };
  }
  return { accion: "push", href: fallbackHref };
}
