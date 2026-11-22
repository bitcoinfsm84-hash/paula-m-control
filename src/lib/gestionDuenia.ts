/**
 * Gestión unificada de la dueña (Fase 66) — piezas puras.
 *
 * Presupuestos de inversión con seña opcional y pagos parciales por avance.
 * No toca gastos, caja ni balance.
 */

export type TipoPagoPresupuesto = "sena" | "avance";

export interface PagoPresupuesto {
  id?: string;
  monto: number;
  tipo: TipoPagoPresupuesto;
  fecha: string;
  nota?: string | null;
}

export interface ResumenPresupuesto {
  total: number;
  pagado: number;
  sena: number;
  avances: number;
  saldo: number;
  porcentaje: number;
}

function montoValido(valor: unknown): number {
  const numero = Number(valor);
  return Number.isFinite(numero) && numero > 0 ? numero : 0;
}

/** Totales de un presupuesto: pagado (seña + avances), saldo y avance %. */
export function calcularResumenPresupuesto(
  montoTotal: number,
  pagos: readonly PagoPresupuesto[],
): ResumenPresupuesto {
  const total = montoValido(montoTotal);
  let pagado = 0;
  let sena = 0;
  let avances = 0;

  for (const pago of pagos) {
    const monto = montoValido(pago.monto);
    if (monto <= 0) continue;
    pagado += monto;
    if (pago.tipo === "sena") sena += monto;
    else avances += monto;
  }

  const saldo = Math.max(0, total - pagado);
  const porcentaje =
    total > 0 ? Math.min(100, Math.round((pagado / total) * 100)) : 0;

  return { total, pagado, sena, avances, saldo, porcentaje };
}

/** Valida un pago nuevo contra el saldo restante. */
export function validarPagoPresupuesto(
  montoTotal: number,
  pagos: readonly PagoPresupuesto[],
  monto: number,
): { ok: boolean; error?: string } {
  const valor = Number(monto);
  if (!Number.isFinite(valor) || valor <= 0) {
    return { ok: false, error: "El monto debe ser mayor a 0." };
  }
  const { saldo } = calcularResumenPresupuesto(montoTotal, pagos);
  if (valor > saldo) {
    return { ok: false, error: "El pago supera el saldo restante." };
  }
  return { ok: true };
}

/** Nombre de proveedor normalizado (sin espacios repetidos). */
export function normalizarNombreProveedor(valor: unknown): string {
  return String(valor ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
}
