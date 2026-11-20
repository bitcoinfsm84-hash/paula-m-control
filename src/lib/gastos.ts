// Imports relativos con extensión `.ts`: este módulo se testea con node --test
// (no resuelve el alias `@/`).
import type { Gasto, GastoInput, MedioGasto } from "../types/models.ts";

/**
 * Helpers puros de egresos / pagos a proveedores (Fase 47).
 *
 * Validan el formulario y calculan totales por día, medio y categoría. La UI,
 * la caja y el balance consumen estas mismas funciones para no duplicar reglas.
 */

/** Medios disponibles (mismos que los cobros + “otro”). */
export const MEDIOS_GASTO: ReadonlyArray<{ valor: MedioGasto; label: string }> = [
  { valor: "efectivo", label: "Efectivo" },
  { valor: "transferencia", label: "Transferencia" },
  { valor: "otro", label: "Otro" },
];

/** Categorías sugeridas (el formulario permite escribir otra). */
export const CATEGORIAS_GASTO: readonly string[] = [
  "insumos",
  "compras",
  "servicios",
  "alquiler",
  "sueldos",
  "envíos",
  "impuestos",
  "otros",
];

/** Tope de `numeric(12,2)` en Supabase. */
const MAX_MONTO = 9_999_999_999.99;

/** Fecha ISO simple (YYYY-MM-DD), sin hora. */
const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/** ¿La fecha existe de verdad? (rechaza 2026-02-31). */
export function esFechaISOReal(valor: string | null | undefined): boolean {
  const fecha = String(valor ?? "").trim();
  if (!FECHA_ISO.test(fecha)) return false;
  const [anio, mes, dia] = fecha.split("-").map(Number);
  const comprobacion = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    comprobacion.getUTCFullYear() === anio &&
    comprobacion.getUTCMonth() === mes - 1 &&
    comprobacion.getUTCDate() === dia
  );
}

function redondear2(valor: number): number {
  return Math.round(valor * 100) / 100;
}

/** ¿Es un medio válido? */
export function esMedioGasto(valor: unknown): valor is MedioGasto {
  return MEDIOS_GASTO.some((medio) => medio.valor === valor);
}

export type ValidacionGasto =
  | { ok: true; gasto: GastoInput }
  | { ok: false; error: string };

/**
 * Valida y normaliza el formulario de un gasto.
 *
 * - `proveedor`: 1..80 caracteres (sin espacios sobrantes).
 * - `categoria`: 1..40 (por defecto “insumos”).
 * - `monto`: número finito, > 0 y ≤ tope de la columna.
 * - `fecha`: `YYYY-MM-DD` y no puede ser futura (se compara como texto ISO).
 * - `notas`: hasta 500 caracteres.
 */
export function validarGasto(
  entrada: GastoInput,
  opciones: { hoy: string },
): ValidacionGasto {
  const proveedor = (entrada.proveedor ?? "").trim();
  if (proveedor.length === 0) {
    return { ok: false, error: "Poné el nombre del proveedor." };
  }
  if (proveedor.length > 80) {
    return { ok: false, error: "El proveedor no puede superar los 80 caracteres." };
  }

  const categoria = (entrada.categoria ?? "").trim() || "insumos";
  if (categoria.length > 40) {
    return { ok: false, error: "La categoría no puede superar los 40 caracteres." };
  }

  const monto = Number(entrada.monto);
  if (!Number.isFinite(monto) || monto <= 0) {
    return { ok: false, error: "El monto tiene que ser mayor a cero." };
  }
  if (monto > MAX_MONTO) {
    return { ok: false, error: "El monto es demasiado alto." };
  }

  if (!esMedioGasto(entrada.medio)) {
    return { ok: false, error: "Elegí un medio de pago válido." };
  }

  const fecha = String(entrada.fecha ?? "").trim();
  if (!esFechaISOReal(fecha)) {
    return { ok: false, error: "La fecha del gasto no es válida." };
  }
  if (fecha > opciones.hoy) {
    return { ok: false, error: "La fecha no puede ser futura." };
  }

  const notas = (entrada.notas ?? "").trim();
  if (notas.length > 500) {
    return { ok: false, error: "Las notas no pueden superar los 500 caracteres." };
  }

  return {
    ok: true,
    gasto: {
      proveedor,
      categoria,
      monto: redondear2(monto),
      medio: entrada.medio,
      fecha,
      notas: notas || null,
    },
  };
}

/** Totales de una lista de gastos (los inactivos no cuentan). */
export interface TotalesGastos {
  total: number;
  efectivo: number;
  transferencia: number;
  otro: number;
  cantidad: number;
}

/** Suma por medio, ignorando los desactivados. */
export function totalesGastos(gastos: readonly Gasto[]): TotalesGastos {
  const totales: TotalesGastos = {
    total: 0,
    efectivo: 0,
    transferencia: 0,
    otro: 0,
    cantidad: 0,
  };

  for (const gasto of gastos) {
    if (gasto.activo === false) continue;
    const monto = Number(gasto.monto);
    if (!Number.isFinite(monto) || monto <= 0) continue;
    totales.total += monto;
    totales.cantidad += 1;
    if (gasto.medio === "efectivo") totales.efectivo += monto;
    else if (gasto.medio === "transferencia") totales.transferencia += monto;
    else totales.otro += monto;
  }

  return {
    total: redondear2(totales.total),
    efectivo: redondear2(totales.efectivo),
    transferencia: redondear2(totales.transferencia),
    otro: redondear2(totales.otro),
    cantidad: totales.cantidad,
  };
}

/** Egresos de un día puntual (para el cierre de caja). */
export function gastosDelDia(
  gastos: readonly Gasto[],
  fecha: string,
): TotalesGastos {
  return totalesGastos(
    gastos.filter((gasto) => gasto.fecha === fecha && gasto.activo !== false),
  );
}

/** Egresos de un mes (`YYYY-MM`). */
export function gastosDelMes(
  gastos: readonly Gasto[],
  mes: string,
): Gasto[] {
  return gastos.filter(
    (gasto) =>
      gasto.activo !== false && String(gasto.fecha ?? "").slice(0, 7) === mes,
  );
}

/** Desglose por categoría, de mayor a menor. */
export function totalesPorCategoria(
  gastos: readonly Gasto[],
): Array<{ categoria: string; total: number; cantidad: number }> {
  const mapa = new Map<string, { total: number; cantidad: number }>();

  for (const gasto of gastos) {
    if (gasto.activo === false) continue;
    const monto = Number(gasto.monto);
    if (!Number.isFinite(monto) || monto <= 0) continue;
    const categoria = (gasto.categoria ?? "").trim() || "otros";
    const actual = mapa.get(categoria) ?? { total: 0, cantidad: 0 };
    actual.total += monto;
    actual.cantidad += 1;
    mapa.set(categoria, actual);
  }

  return [...mapa.entries()]
    .map(([categoria, datos]) => ({
      categoria,
      total: redondear2(datos.total),
      cantidad: datos.cantidad,
    }))
    .sort((a, b) => b.total - a.total || a.categoria.localeCompare(b.categoria));
}

/**
 * Utilidad del mes: cobros menos egresos.
 *
 * Puede ser negativa (mes con más pagos que cobros); se redondea a centavos.
 */
export function utilidadDelMes(cobrado: number, egresos: number): number {
  const cobros = Number.isFinite(cobrado) ? cobrado : 0;
  const gastos = Number.isFinite(egresos) ? egresos : 0;
  return redondear2(cobros - gastos);
}
