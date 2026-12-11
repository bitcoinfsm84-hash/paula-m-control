import {
  calcularPeriodos,
  type PlanComercial,
} from "./planesComerciales.ts";
import type { ContadorPro } from "./contadorPro.ts";

/**
 * Presentación del Plan Pro con el precio del tramo vigente.
 *
 * El contador público devuelve el precio mensual del próximo cupo. Para la
 * landing se clona el plan solo para mostrar: se reemplaza `precioArs`, se
 * recalculan los períodos con los mismos descuentos y se anula el USD base
 * (el comercial guardado es el de la tarifa estándar). Así no se toca
 * `planesComerciales` ni `precioLanding`.
 */

export function planConTramo(
  plan: PlanComercial,
  precioMensual: number,
  precioUsd?: number | null,
): PlanComercial {
  const precio =
    Number.isFinite(precioMensual) && precioMensual > 0
      ? Math.round(precioMensual)
      : plan.precioArs;
  const usd =
    typeof precioUsd === "number" &&
    Number.isFinite(precioUsd) &&
    precioUsd > 0
      ? Math.round(precioUsd * 100) / 100
      : null;

  return {
    ...plan,
    precioArs: precio,
    precioBaseUsd: usd,
    periodos: calcularPeriodos(precio, plan.descuentos),
  };
}

/** Precio mensual del próximo cupo; si no hay contador, el de lista. */
export function precioMensualPro(
  contador: ContadorPro | null | undefined,
  plan: PlanComercial,
): number {
  const precio = Number(contador?.precioArs);
  return Number.isFinite(precio) && precio > 0
    ? Math.round(precio)
    : plan.precioArs;
}
