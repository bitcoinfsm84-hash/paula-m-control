import { normalizarMoneda, type Moneda } from "./monedas.ts";

/**
 * Primeros pasos de la dueña (Fase 87).
 *
 * El primero es explícito: elegir la moneda del negocio antes de cargar
 * catálogo u operación. Este módulo es puro (sin React ni Supabase) para
 * poder testear la regla del gate y los textos por separado.
 */

export interface EstadoMonedaPrimerosPasos {
  rol?: string | null;
  /**
   * Fase 87: `null` = pendiente, string = confirmada.
   * `undefined` = la base todavía no tiene la columna: no se muestra el paso.
   */
  monedaConfirmadaEn?: string | null;
}

export interface PasoPrimerosPasos {
  id: "moneda" | "datos" | "producto";
  titulo: string;
  detalle: string;
}

export const PASOS_PRIMEROS_PASOS: readonly PasoPrimerosPasos[] = [
  {
    id: "moneda",
    titulo: "Elegí la moneda de tu negocio",
    detalle:
      "Define cómo se muestran precios, ventas, caja y reportes. No convierte importes ya cargados.",
  },
  {
    id: "datos",
    titulo: "Completá los datos del negocio",
    detalle: "Nombre, WhatsApp y logo para tus recibos y tu catálogo.",
  },
  {
    id: "producto",
    titulo: "Cargá tu primer producto",
    detalle: "Con precio, stock y fotos ya podés compartir tu catálogo.",
  },
] as const;

/**
 * El gate se muestra sólo a la dueña (admin) cuando la moneda existe en la
 * base pero todavía no fue confirmada. `undefined` (sin Fase 87) no molesta.
 */
export function requiereConfirmarMoneda(
  estado: EstadoMonedaPrimerosPasos | null | undefined,
): boolean {
  if (!estado) return false;
  if (estado.rol !== "admin") return false;
  return estado.monedaConfirmadaEn === null;
}

/** Moneda inicial del selector: la del negocio, saneada a una válida. */
export function monedaInicialPrimerosPasos(moneda: unknown): Moneda {
  return normalizarMoneda(moneda);
}

/** Texto accesible del paso 1 ("Paso 1 de 3"). */
export function etiquetaPasoMoneda(): string {
  return "Primeros pasos · 1 de 3";
}
