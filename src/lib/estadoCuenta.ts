/**
 * Cálculo del saldo pendiente para el comprobante "Estado de Cuenta".
 *
 * Regla de negocio: el monto principal NUNCA es el total original de la venta.
 * Es la suma de lo que todavía falta cobrar, incluyendo las cuotas parciales.
 * Las cuotas pagadas o sin saldo se descartan del cronograma y del total.
 */

export interface CuotaEstadoCuenta {
  numero: number;
  /** Monto original de la cuota (o saldo, si no se conoce el pagado). */
  monto: number;
  fecha_vencimiento: string;
  /** Marca explícita de cuota saldada. */
  pagada?: boolean;
  /** Estado efectivo de la cuota (pagada, parcial, vencida, hoy, futura). */
  estado?: string;
  /** Saldo pendiente explícito, si quien arma los datos lo conoce. */
  saldo?: number;
  /** Monto ya pagado de la cuota, para calcular el saldo. */
  pagado?: number;
  producto?: string;
}

const TOLERANCIA = 0.01;

function aNumero(valor: unknown): number {
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : 0;
}

function redondear2(valor: number): number {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

/** Saldo pendiente de una cuota. Devuelve 0 si ya está pagada. */
export function saldoDeCuota(cuota: CuotaEstadoCuenta): number {
  if (cuota.pagada || cuota.estado === "pagada") return 0;

  if (cuota.saldo !== undefined && cuota.saldo !== null) {
    const saldo = aNumero(cuota.saldo);
    return saldo > TOLERANCIA ? redondear2(saldo) : 0;
  }

  const saldo = aNumero(cuota.monto) - aNumero(cuota.pagado);
  return saldo > TOLERANCIA ? redondear2(saldo) : 0;
}

/**
 * Devuelve solo las cuotas con saldo (pendientes o parciales), con el saldo
 * calculado en `saldo`. Conserva el orden recibido.
 */
export function cuotasPendientes(
  cuotas?: readonly CuotaEstadoCuenta[] | null,
): CuotaEstadoCuenta[] {
  if (!Array.isArray(cuotas)) return [];

  return cuotas
    .map((cuota) => ({ ...cuota, saldo: saldoDeCuota(cuota) }))
    .filter((cuota) => (cuota.saldo ?? 0) > TOLERANCIA);
}

/** ¿La cuota tiene algo pagado pero todavía debe? (para mostrar "parcial") */
export function esCuotaParcial(cuota: CuotaEstadoCuenta): boolean {
  if (cuota.pagada || cuota.estado === "pagada") return false;
  const pagado = aNumero(cuota.pagado);
  return pagado > TOLERANCIA && saldoDeCuota(cuota) > TOLERANCIA;
}

/**
 * Total a cobrar. Si vienen cuotas, manda la suma de sus saldos pendientes;
 * si no vienen, se usa el respaldo (normalmente `saldoRestante`/`deudaTotal`).
 */
export function totalSaldoPendiente(
  cuotas?: readonly CuotaEstadoCuenta[] | null,
  respaldo?: number | null,
): number {
  if (Array.isArray(cuotas) && cuotas.length > 0) {
    const total = cuotasPendientes(cuotas).reduce(
      (suma, cuota) => suma + (cuota.saldo ?? 0),
      0,
    );
    return redondear2(total);
  }

  const numero = aNumero(respaldo);
  return numero > TOLERANCIA ? redondear2(numero) : 0;
}
