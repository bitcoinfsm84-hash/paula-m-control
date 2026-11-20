// Import relativo con extensión `.ts`: este módulo se testea con node --test
// (no resuelve el alias `@/`).
import { formatMoney } from "../../lib/format.ts";

/**
 * Texto del subtítulo del encabezado de `/productos` (Fase 46).
 *
 * La valuación del inventario a precio de venta es información del negocio:
 * sólo la ve la dueña. Para empleadas y revendedoras se mantiene el conteo de
 * productos (que ya es visible en la lista), sin el monto.
 *
 * Es una función pura para poder testearla sin React y sin navegador.
 */

export interface ResumenCatalogoOpciones {
  /** Cantidad de productos activos del negocio. */
  cantidad: number;
  /** Suma de precio de venta × stock. */
  valorVenta: number;
  /** Sólo la dueña (o admin del negocio) ve la valuación. */
  esAdmin: boolean;
}

/** Cantidad segura: entero no negativo (NaN/negativos → 0). */
function cantidadSegura(cantidad: number): number {
  if (!Number.isFinite(cantidad)) return 0;
  return Math.max(0, Math.trunc(cantidad));
}

/** Monto seguro: número finito no negativo (NaN/negativos → 0). */
function montoSeguro(valor: number): number {
  if (!Number.isFinite(valor) || valor < 0) return 0;
  return valor;
}

/**
 * `"201 productos · $ 92.971.604 a precio de venta"` para la dueña;
 * `"201 productos"` para cualquier otro rol.
 */
export function textoResumenCatalogo({
  cantidad,
  valorVenta,
  esAdmin,
}: ResumenCatalogoOpciones): string {
  const total = cantidadSegura(cantidad);
  const base = `${total} ${total === 1 ? "producto" : "productos"}`;

  if (!esAdmin) return base;

  return `${base} · ${formatMoney(montoSeguro(valorVenta))} a precio de venta`;
}
