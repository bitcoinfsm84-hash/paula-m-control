/**
 * Tarifario comercial de Paula M control (landing pública).
 *
 * Este módulo es la **fuente única** de los números que se publican en
 * `/inicio`. No reemplaza a la base: lo que efectivamente se cobra vive en
 * `public.planes` (`precio_usd`, que desde la Fase 65 contiene ARS) y lo
 * muestra `/suscripcion` vía la RPC `mi_suscripcion`.
 *
 * Reglas de negocio:
 * - El piso del tarifario es **USD 25 por negocio/mes** (no por persona).
 * - Los `nombre` y los límites tienen que coincidir con el seed de
 *   `supabase/sql/fase4-suscripciones.sql`; hay un test que lo verifica.
 * - Todos los planes incluyen el sistema completo: el plan solo cambia el
 *   tamaño del equipo y el acompañamiento. **No hay feature gating.**
 *
 * Es un módulo puro a propósito (sin React, Next ni alias `@/`) para poder
 * testearlo con `node --test`.
 *
 * Precios en base: `supabase/sql/fase73-precios-planes.sql`.
 */

/** Tipo de cambio de referencia usado al publicar el tarifario (Fase 65). */
export const ARS_POR_USD_REFERENCIA = 1_000;

/** Piso comercial: ningún plan puede publicarse por debajo de esto. */
export const PRECIO_MINIMO_USD = 25;

/**
 * Días de prueba gratis que se comunican en la landing y en el registro.
 * La Fase 74 los hace efectivos en la base (antes eran 45).
 */
export const DIAS_PRUEBA = 15;

export type PlanComercialId = "emprendedor" | "equipo" | "mayorista";

/** Plazos publicados. El precio de 30 días es el mensual base. */
export const DURACIONES_PLAN = [30, 90, 120, 180, 365] as const;
export type DuracionPlan = (typeof DURACIONES_PLAN)[number];

/** Meses que representa cada plazo para calcular el proporcional. */
export const MESES_POR_DURACION: Record<DuracionPlan, number> = {
  30: 1,
  90: 3,
  120: 4,
  180: 6,
  365: 12,
};

/** Descuento por plazo (sobre el proporcional mensual). */
export const DESCUENTO_POR_DURACION: Record<DuracionPlan, number> = {
  30: 0,
  90: 0.05,
  120: 0.08,
  180: 0.09,
  365: 0.15,
};

export interface PlanPeriodo {
  dias: DuracionPlan;
  precioArs: number;
}

export interface PlanComercial {
  id: PlanComercialId;
  /** Debe coincidir con `planes.nombre` (unique en la base). */
  nombre: string;
  /** Bajada corta de la tarjeta. */
  para: string;
  /** Precio mensual en ARS, por negocio (no por persona). */
  precioArs: number;
  /** Referencia en USD para el ancla comercial. */
  precioUsdRef: number;
  /** Debe coincidir con `planes.limite_empleados`. */
  limiteEmpleados: number;
  /** Debe coincidir con `planes.limite_revendedores`. */
  limiteRevendedores: number;
  /** Días de duración del período (si la base lo informa). */
  diasDuracion?: number;
  /** Precios por plazo (30/90/120/180/365), con descuento por mayor plazo. */
  periodos: readonly PlanPeriodo[];
  /** Descuento aplicado por plazo, como fracción (0.09 = 9%). */
  descuentos: Record<DuracionPlan, number>;
  /** Plan que se destaca en la grilla. */
  destacado?: boolean;
}

/** Fila mínima y pública que devuelve `planes_publicos()` (sin ids ni datos internos). */
export interface PlanPublico {
  nombre: string;
  precioArs: number;
  limiteEmpleados: number;
  limiteRevendedores: number;
  diasDuracion: number;
  /** Mapa `{ "30": 50000, "90": 142500, ... }` si la base lo informa. */
  preciosPeriodos?: Record<string, number>;
  /** Mapa de porcentajes `{ "30": 0, "90": 5, ... }` si la base lo informa. */
  descuentosPeriodos?: Record<string, number>;
}

/** Precio proporcional con descuento por plazo. */
export function calcularPeriodos(
  precioMensual: number,
  descuentos: Partial<Record<DuracionPlan, number>> = DESCUENTO_POR_DURACION,
): PlanPeriodo[] {
  const base = Number.isFinite(precioMensual) && precioMensual > 0
    ? precioMensual
    : 0;

  return DURACIONES_PLAN.map((dias) => {
    const descuento = Number(descuentos[dias]);
    const seguro = Number.isFinite(descuento)
      ? Math.min(0.95, Math.max(0, descuento))
      : DESCUENTO_POR_DURACION[dias];
    return {
      dias,
      precioArs: Math.round(
        base * MESES_POR_DURACION[dias] * (1 - seguro),
      ),
    };
  });
}

/** Precio de un plan para un plazo; cae al proporcional si falta el dato. */
export function precioPeriodo(
  plan: Pick<PlanComercial, "precioArs" | "periodos" | "descuentos">,
  dias: DuracionPlan,
): number {
  return (
    plan.periodos.find((periodo) => periodo.dias === dias)?.precioArs ??
    calcularPeriodos(plan.precioArs, plan.descuentos).find(
      (periodo) => periodo.dias === dias,
    )?.precioArs ??
    plan.precioArs
  );
}

/** Descuento (fracción) del plan para un plazo. */
export function descuentoPeriodo(
  plan: Pick<PlanComercial, "descuentos">,
  dias: DuracionPlan,
): number {
  const valor = Number(plan.descuentos?.[dias]);
  return Number.isFinite(valor)
    ? Math.min(0.95, Math.max(0, valor))
    : DESCUENTO_POR_DURACION[dias] ?? 0;
}

export function etiquetaDuracion(dias: DuracionPlan): string {
  const meses = MESES_POR_DURACION[dias] ?? 1;
  return `${meses} ${meses === 1 ? "mes" : "meses"} (${dias} días)`;
}

/**
 * Los tres planes, en orden de precio ascendente.
 *
 * Tarifario vigente: USD 50 / 100 / 150 (a la referencia de $1.000).
 * Todos superan el piso comercial de USD 25 por negocio/mes.
 */
const PLANES_BASE: ReadonlyArray<
  Omit<PlanComercial, "periodos" | "descuentos">
> = [
  {
    id: "emprendedor",
    nombre: "Emprendedor",
    para: "Para arrancar sola",
    precioArs: 50_000,
    precioUsdRef: 50,
    limiteEmpleados: 1,
    limiteRevendedores: 2,
  },
  {
    id: "equipo",
    nombre: "Equipo",
    para: "Para el local con equipo",
    precioArs: 100_000,
    precioUsdRef: 100,
    limiteEmpleados: 3,
    limiteRevendedores: 8,
    destacado: true,
  },
  {
    id: "mayorista",
    nombre: "Mayorista",
    para: "Para vender al por mayor",
    precioArs: 150_000,
    precioUsdRef: 150,
    limiteEmpleados: 10,
    limiteRevendedores: 25,
  },
];

export const PLANES_COMERCIALES: readonly PlanComercial[] = PLANES_BASE.map(
  (plan) => ({
    ...plan,
    periodos: calcularPeriodos(plan.precioArs),
    descuentos: { ...DESCUENTO_POR_DURACION },
  }),
);

/** Precio mínimo en ARS que habilita el piso comercial. */
export function pisoArs(): number {
  return PRECIO_MINIMO_USD * ARS_POR_USD_REFERENCIA;
}

/**
 * Margen del piso: el ARS guardado puede quedar por debajo del nominal porque
 * el precio comercial es en USD y el blue cambia. 10% de tolerancia.
 */
export const TOLERANCIA_PISO_ARS = 0.1;

/**
 * ¿El plan respeta el piso de USD 25 y la coherencia ARS ↔ USD?
 *
 * El precio comercial es en **USD** y el ARS guardado se calcula con el blue
 * vigente, así que ya no es un múltiplo fijo de $1.000: se acepta cualquier
 * ARS por encima de la referencia nominal (con la tolerancia del piso).
 * Lo usa el test; la landing no necesita evaluarlo en runtime.
 */
export function planCumplePiso(plan: PlanComercial): boolean {
  if (!Number.isFinite(plan.precioArs) || !Number.isFinite(plan.precioUsdRef)) {
    return false;
  }
  if (plan.precioUsdRef < PRECIO_MINIMO_USD) return false;
  if (plan.precioArs < pisoArs()) return false;

  const arsMinimo =
    plan.precioUsdRef * ARS_POR_USD_REFERENCIA * (1 - TOLERANCIA_PISO_ARS);
  return plan.precioArs >= arsMinimo;
}

/** Etiqueta de límites para una tarjeta: "1 empleada · 2 revendedoras". */
export function etiquetaLimites(plan: PlanComercial): string {
  const empleada = plan.limiteEmpleados === 1 ? "empleada" : "empleadas";
  const revendedora =
    plan.limiteRevendedores === 1 ? "revendedora" : "revendedoras";
  return `${plan.limiteEmpleados} ${empleada} · ${plan.limiteRevendedores} ${revendedora}`;
}

function normalizarNombre(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^plan\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function filaPublicaValida(fila: PlanPublico): boolean {
  return (
    Boolean(fila.nombre.trim()) &&
    Number.isFinite(fila.precioArs) &&
    fila.precioArs > 0 &&
    Number.isFinite(fila.limiteEmpleados) &&
    fila.limiteEmpleados >= 0 &&
    Number.isFinite(fila.limiteRevendedores) &&
    fila.limiteRevendedores >= 0 &&
    Number.isFinite(fila.diasDuracion) &&
    fila.diasDuracion >= 1
  );
}

function normalizarDescuentos(
  descuentos: Record<string, number> | undefined,
): Record<DuracionPlan, number> {
  const salida = {} as Record<DuracionPlan, number>;

  for (const dias of DURACIONES_PLAN) {
    const crudo = Number(descuentos?.[String(dias)]);
    salida[dias] =
      Number.isFinite(crudo) && crudo >= 0 && crudo <= 100
        ? crudo / 100
        : DESCUENTO_POR_DURACION[dias];
  }

  return salida;
}

function normalizarPreciosPeriodos(
  precios: Record<string, number> | undefined,
  precioMensual: number,
  descuentos: Record<DuracionPlan, number>,
): Record<DuracionPlan, number> {
  const precio30 = Number(precios?.["30"]);
  const base =
    Number.isFinite(precio30) && precio30 > 0 ? precio30 : precioMensual;
  const calculados = calcularPeriodos(base, descuentos);
  const salida = {} as Record<DuracionPlan, number>;

  for (const { dias, precioArs } of calculados) {
    const crudo = Number(precios?.[String(dias)]);
    salida[dias] =
      Number.isFinite(crudo) && crudo > 0 ? Math.round(crudo) : precioArs;
  }

  return salida;
}

/**
 * Cruza los planes vigentes de la base con el tarifario comercial.
 *
 * - Primero busca por nombre normalizado (el seed usa los mismos nombres).
 * - Si la dueña/superadmin renombró un plan, intenta por límites de equipo.
 * - Si una fila es inválida o no hay nube, se conserva el valor de respaldo.
 *
 * El resultado tiene siempre los tres planes comerciales, con el copy de la
 * landing y los números vigentes de `public.planes`.
 */
export function combinarPlanes(
  planesNube: readonly PlanPublico[] | null | undefined,
): PlanComercial[] {
  const base = PLANES_COMERCIALES.map((plan) => ({ ...plan }));
  if (!planesNube || planesNube.length === 0) return base;

  const filas = planesNube.filter(filaPublicaValida);

  const combinados: PlanComercial[] = [];
  for (const plan of base) {
    const porNombre = filas.find(
      (fila) => normalizarNombre(fila.nombre) === normalizarNombre(plan.nombre),
    );
    const fila =
      porNombre ??
      filas.find(
        (item) =>
          item.limiteEmpleados === plan.limiteEmpleados &&
          item.limiteRevendedores === plan.limiteRevendedores,
      );
    if (!fila) continue;

    const descuentos = normalizarDescuentos(fila.descuentosPeriodos);
    const precios = normalizarPreciosPeriodos(
      fila.preciosPeriodos,
      fila.precioArs,
      descuentos,
    );
    const periodos = DURACIONES_PLAN.map((dias) => ({
      dias,
      precioArs: precios[dias],
    }));

    combinados.push({
      ...plan,
      nombre: fila.nombre.trim(),
      precioArs: precios[30],
      precioUsdRef: Math.max(
        1,
        Math.round(precios[30] / ARS_POR_USD_REFERENCIA),
      ),
      limiteEmpleados: fila.limiteEmpleados,
      limiteRevendedores: fila.limiteRevendedores,
      diasDuracion: fila.diasDuracion,
      periodos,
      descuentos,
    });
  }

  // Si ninguna fila se pudo cruzar (nombres/límites distintos), mostramos el
  // tarifario de respaldo antes que una landing vacía o con datos viejos
  // incoherentes (por ejemplo, un seed anterior a la Fase 73).
  if (combinados.length === 0) return base;
  // No validamos orden ascendente: confiamos en que la base es la fuente de verdad.
  // Si los precios no son estrictamente ascendentes, solo logueamos warning
  // en desarrollo y usamos los datos de la nube (fuente de verdad).
  if (process.env.NODE_ENV !== "production") {
    const precios = combinados.map((plan) => plan.precioArs);
    const ordenados = [...precios].sort((a, b) => a - b);
    if (precios.some((precio, indice) => precio !== ordenados[indice])) {
      console.warn("[planes] precios de la nube no son ascendentes:", precios);
    }
  }

  return combinados;
}
