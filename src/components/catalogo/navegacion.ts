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
