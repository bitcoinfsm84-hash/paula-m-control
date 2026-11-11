import { addDays, addWeeks, addMonths, isSunday } from "date-fns";
import type { FrecuenciaCuota } from "@/types/models";

export interface PlanCuotasConfig {
  total: number;
  cantidadCuotas: number;
  frecuencia: FrecuenciaCuota;
  fechaInicio?: Date | string;
  saltarDomingos?: boolean;
}

export interface CuotaCalculada {
  numeroCuota: number;
  monto: number;
  fechaVencimiento: string; // formato YYYY-MM-DD
}

/**
 * Ajusta una fecha si cae en domingo y está activada la opción de saltar domingos
 */
function ajustarSiEsDomingo(fecha: Date, saltarDomingos: boolean): Date {
  if (saltarDomingos && isSunday(fecha)) {
    return addDays(fecha, 1); // Pasa al lunes siguiente
  }
  return fecha;
}

/**
 * Formatea un objeto Date a string YYYY-MM-DD
 */
function toDateString(fecha: Date): string {
  const y = fecha.getFullYear();
  const m = String(fecha.getMonth() + 1).padStart(2, "0");
  const d = String(fecha.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Calcula el cronograma exacto de cuotas con montos balanceados y fechas de vencimiento
 */
export function calcularPlanCuotas(config: PlanCuotasConfig): CuotaCalculada[] {
  const {
    total,
    cantidadCuotas,
    frecuencia,
    fechaInicio = new Date(),
    saltarDomingos = true,
  } = config;

  if (cantidadCuotas <= 0 || total <= 0) {
    return [];
  }

  const baseDate = typeof fechaInicio === "string" ? new Date(fechaInicio) : new Date(fechaInicio);

  // Redondeo base por cuota
  const montoBase = Math.floor(total / cantidadCuotas);
  const diferencia = total - montoBase * cantidadCuotas;

  const cuotas: CuotaCalculada[] = [];
  let currentDate = new Date(baseDate);

  for (let i = 1; i <= cantidadCuotas; i++) {
    let fechaVencimiento: Date;

    if (frecuencia === "diario") {
      // Avanza un día
      currentDate = addDays(currentDate, 1);
      currentDate = ajustarSiEsDomingo(currentDate, saltarDomingos);
      fechaVencimiento = new Date(currentDate);
    } else if (frecuencia === "semanal") {
      // Avanza semanas desde la fecha base
      fechaVencimiento = addWeeks(baseDate, i);
      fechaVencimiento = ajustarSiEsDomingo(fechaVencimiento, saltarDomingos);
    } else if (frecuencia === "quincenal") {
      // Cada 15 días
      fechaVencimiento = addDays(baseDate, i * 15);
      fechaVencimiento = ajustarSiEsDomingo(fechaVencimiento, saltarDomingos);
    } else if (frecuencia === "mensual") {
      // Avanza meses desde la fecha base
      fechaVencimiento = addMonths(baseDate, i);
      fechaVencimiento = ajustarSiEsDomingo(fechaVencimiento, saltarDomingos);
    } else {
      // Personalizado: por defecto semanal
      fechaVencimiento = addWeeks(baseDate, i);
      fechaVencimiento = ajustarSiEsDomingo(fechaVencimiento, saltarDomingos);
    }

    // La primera cuota absorbe el remanente del redondeo si lo hubiera
    const montoCuota = i === 1 ? montoBase + diferencia : montoBase;

    cuotas.push({
      numeroCuota: i,
      monto: montoCuota,
      fechaVencimiento: toDateString(fechaVencimiento),
    });
  }

  return cuotas;
}
