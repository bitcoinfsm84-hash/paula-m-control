import type { FrecuenciaCuota } from "../types/models";

/**
 * Cálculo del cronograma de cuotas de una venta a crédito.
 *
 * - El reparto es exacto: la suma de las cuotas siempre es igual al total.
 *   Cuando sobra, se reparte de a una unidad monetaria por cuota (método del
 *   residuo mayor), nunca todo el sobrante en la primera cuota.
 * - Las fechas se construyen y formatean en hora local; nunca se usa
 *   `toISOString()` para fechas de calendario.
 * - `saltarDomingos` mueve el vencimiento al lunes siguiente, encadenando desde
 *   la fecha ajustada para no repetir ni saltear días en los planes diarios.
 *
 * Autocontenido a propósito (solo `import type`): los tests lo ejecutan con
 * Node directo y no hay dependencias de fechas que puedan desfasar por UTC.
 */

export interface PlanCuotasConfig {
  /** Monto total del crédito (con recargo incluido). */
  total: number;
  cantidadCuotas: number;
  frecuencia: FrecuenciaCuota;
  /** Fecha de la venta; la primera cuota cae un período después. */
  fechaInicio?: Date | string;
  /** Fuerza la fecha de la primera cuota (opción "primera fecha"). */
  primeraFecha?: Date | string;
  /** Mueve los vencimientos que caen en domingo al lunes. */
  saltarDomingos?: boolean;
}

export interface CuotaCalculada {
  numeroCuota: number;
  monto: number;
  /** `YYYY-MM-DD` en hora local. */
  fechaVencimiento: string;
}

/** Normaliza a una fecha local a las 00:00 (sin pasar por UTC). */
function aFechaLocal(valor: Date | string): Date {
  if (valor instanceof Date) {
    return new Date(valor.getFullYear(), valor.getMonth(), valor.getDate());
  }
  const soloFecha = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor.trim());
  if (soloFecha) {
    return new Date(
      Number(soloFecha[1]),
      Number(soloFecha[2]) - 1,
      Number(soloFecha[3]),
    );
  }
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return new Date(Number.NaN);
  return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
}

function toISODateLocal(fecha: Date): string {
  if (Number.isNaN(fecha.getTime())) return "";
  const anio = fecha.getFullYear();
  const mes = String(fecha.getMonth() + 1).padStart(2, "0");
  const dia = String(fecha.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

function sumarDias(fecha: Date, dias: number): Date {
  const resultado = new Date(fecha);
  resultado.setDate(resultado.getDate() + dias);
  return resultado;
}

/** Suma meses clampeando el día al último del mes destino (31 ene + 1 mes = 28 feb). */
function sumarMeses(fecha: Date, meses: number): Date {
  const primero = new Date(fecha.getFullYear(), fecha.getMonth() + meses, 1);
  const ultimoDia = new Date(
    primero.getFullYear(),
    primero.getMonth() + 1,
    0,
  ).getDate();
  return new Date(
    primero.getFullYear(),
    primero.getMonth(),
    Math.min(fecha.getDate(), ultimoDia),
  );
}

function ajustarDomingo(fecha: Date, saltarDomingos: boolean): Date {
  return saltarDomingos && fecha.getDay() === 0 ? sumarDias(fecha, 1) : fecha;
}

function fechaDeCuota(
  numeroCuota: number,
  frecuencia: FrecuenciaCuota,
  base: Date,
  primera: Date | null,
  anteriorDiario: Date | null,
  saltarDomingos: boolean,
): Date {
  if (numeroCuota === 1 && primera) return new Date(primera);

  if (frecuencia === "diario") {
    const referencia = anteriorDiario ?? base;
    return ajustarDomingo(sumarDias(referencia, 1), saltarDomingos);
  }

  const referencia = primera ?? base;
  const saltos = primera ? numeroCuota - 1 : numeroCuota;

  let fecha: Date;
  if (frecuencia === "quincenal") {
    fecha = sumarDias(referencia, 15 * saltos);
  } else if (frecuencia === "mensual") {
    fecha = sumarMeses(referencia, saltos);
  } else {
    // semanal y personalizado (por defecto, semanal)
    fecha = sumarDias(referencia, 7 * saltos);
  }

  return ajustarDomingo(fecha, saltarDomingos);
}

/**
 * Reparte `total` en `cantidad` cuotas de forma exacta.
 *
 * Trabaja en la unidad mínima que usa el total: centavos si el monto tiene
 * centavos, pesos si es entero. La diferencia (siempre menor que la cantidad de
 * cuotas) se asigna una unidad a cada una de las primeras cuotas.
 */
function repartirMontos(total: number, cantidad: number): number[] {
  const totalCentavos = Math.round(total * 100);
  const usaCentavos = totalCentavos % 100 !== 0;
  const unidadEnCentavos = usaCentavos ? 1 : 100;
  const totalUnidades = Math.round(totalCentavos / unidadEnCentavos);
  const base = Math.floor(totalUnidades / cantidad);
  const residuo = totalUnidades - base * cantidad;

  return Array.from({ length: cantidad }, (_, indice) => {
    const unidades = base + (indice < residuo ? 1 : 0);
    return usaCentavos
      ? Number((unidades / 100).toFixed(2))
      : unidades;
  });
}

/**
 * Calcula el plan completo de cuotas.
 *
 * ```ts
 * calcularPlanCuotas({ total: 100000, cantidadCuotas: 3, frecuencia: "semanal" })
 * // montos [33334, 33333, 33333] y fechas semanales desde fechaInicio
 * ```
 */
export function calcularPlanCuotas(config: PlanCuotasConfig): CuotaCalculada[] {
  const {
    total,
    cantidadCuotas,
    frecuencia,
    fechaInicio = new Date(),
    primeraFecha,
    saltarDomingos = true,
  } = config;

  const cantidad = Math.floor(cantidadCuotas);
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(cantidad)) {
    return [];
  }
  if (cantidad <= 0) return [];

  const base = aFechaLocal(fechaInicio);
  if (Number.isNaN(base.getTime())) return [];

  let primera: Date | null = null;
  if (primeraFecha !== undefined) {
    const fechaPrimera = aFechaLocal(primeraFecha);
    if (Number.isNaN(fechaPrimera.getTime())) return [];
    primera = ajustarDomingo(fechaPrimera, saltarDomingos);
  }

  const montos = repartirMontos(total, cantidad);
  const cuotas: CuotaCalculada[] = [];
  let anteriorDiario: Date | null = null;

  for (let numero = 1; numero <= cantidad; numero += 1) {
    const fecha = fechaDeCuota(
      numero,
      frecuencia,
      base,
      primera,
      anteriorDiario,
      saltarDomingos,
    );

    if (frecuencia === "diario" || (numero === 1 && primera)) {
      anteriorDiario = fecha;
    }

    cuotas.push({
      numeroCuota: numero,
      monto: montos[numero - 1],
      fechaVencimiento: toISODateLocal(fecha),
    });
  }

  return cuotas;
}

const NOMBRES_DIA = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
] as const;

function pluralizarDia(dia: number): string {
  const nombre = NOMBRES_DIA[dia] ?? "";
  return nombre.endsWith("s") ? nombre : `${nombre}s`;
}

function enumerar(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} y ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
}

/**
 * Describe en lenguaje natural cuándo vencen las cuotas, para el resumen del
 * plan: "todos los miércoles", "de lunes a sábado", "el día 11 de cada mes".
 * Se calcula desde las fechas reales del cronograma, no desde la frecuencia.
 */
export function describirVencimientos(
  cuotas: CuotaCalculada[],
  frecuencia: FrecuenciaCuota,
  opciones?: { saltarDomingos?: boolean },
): string {
  const fechas = cuotas
    .map((cuota) => aFechaLocal(cuota.fechaVencimiento))
    .filter((fecha) => !Number.isNaN(fecha.getTime()));

  if (fechas.length === 0) return "según el cronograma";

  const dias = Array.from(new Set(fechas.map((fecha) => fecha.getDay()))).sort(
    (a, b) => a - b,
  );

  if (frecuencia === "diario") {
    return opciones?.saltarDomingos ? "de lunes a sábado" : "todos los días";
  }

  if (frecuencia === "semanal") {
    return `todos los ${enumerar(dias.map(pluralizarDia))}`;
  }

  if (frecuencia === "quincenal") {
    if (dias.length <= 3) {
      return `los ${enumerar(dias.map(pluralizarDia))}`;
    }
    return "cada 15 días";
  }

  // Mensual: importa el día del mes, porque el día de la semana cambia.
  const diasDelMes = Array.from(
    new Set(fechas.map((fecha) => fecha.getDate())),
  ).sort((a, b) => a - b);

  if (diasDelMes.length === 1) {
    return `el día ${diasDelMes[0]} de cada mes`;
  }
  if (diasDelMes.length === 2) {
    return `los días ${diasDelMes[0]} y ${diasDelMes[1]} de cada mes`;
  }
  return "según el cronograma";
}

