/**
 * Fachada del mensaje único de cobro/renovación de GADU Control.
 *
 * La lógica de texto vive en `mensajeCobro.ts` (módulo puro ya existente en el
 * WIP). Este archivo agrega lo que necesita la Fase 2:
 *
 * - una referencia estable para conciliar la transferencia;
 * - helpers para construir el mensaje desde los datos del Plan Pro;
 * - reexporta las funciones puras para que las pantallas importen siempre
 *   desde un único lugar (`@/lib/cobroMensaje`).
 *
 * No conoce React, Supabase ni Next.
 */

export {
  linkCobroPro,
  linkSolicitud,
  mensajeCobro,
  mensajeSolicitudCancelacion,
  mensajeSolicitudGarantia,
  type DatosMensajeCobro,
  type DatosSolicitudCancelacion,
  type DatosSolicitudGarantia,
} from "./mensajeCobro.ts";

import type { DatosMensajeCobro } from "./mensajeCobro.ts";
import type { PlanProDatos } from "./planProDatos.ts";

/** Quita acentos, espacios y caracteres raros para una referencia legible. */
function limpiarReferencia(valor: string | null | undefined): string {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24)
    .toUpperCase();
}

/**
 * Referencia de pago sugerida: `GADU-<slug>-<AAAAMMDD>`.
 *
 * No es una clave única de base: es una ayuda para que SuperAdmin concilie el
 * comprobante. Si no hay slug, usa el id corto del negocio.
 */
export function crearReferenciaCobro(datos: {
  slug?: string | null;
  negocioId?: string | null;
  fecha?: Date;
}): string {
  const base =
    limpiarReferencia(datos.slug) ||
    limpiarReferencia(datos.negocioId?.replace(/-/g, "").slice(0, 8)) ||
    "COMERCIO";
  const fecha = datos.fecha ?? new Date();
  const yyyy = fecha.getUTCFullYear();
  const mm = String(fecha.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(fecha.getUTCDate()).padStart(2, "0");
  return `GADU-${base}-${yyyy}${mm}${dd}`;
}

/**
 * Completa un `DatosMensajeCobro` con los datos de la suscripción Pro.
 * Los campos que ya vienen en `extras` tienen prioridad (por ejemplo, el
 * alias que el comercio ve en pantalla).
 */
export function datosCobroDesdePlan(
  plan: PlanProDatos | null | undefined,
  extras: Partial<DatosMensajeCobro> = {},
): DatosMensajeCobro {
  return {
    comercio: extras.comercio ?? null,
    slug: extras.slug ?? plan?.slug ?? null,
    cuenta: extras.cuenta ?? null,
    plan: extras.plan ?? "Pro",
    cupo: extras.cupo ?? plan?.cupoNumero ?? null,
    tramo: extras.tramo ?? plan?.tramo ?? null,
    monto: extras.monto ?? plan?.precioPactadoArs ?? null,
    alias: extras.alias ?? null,
    cbu: extras.cbu ?? null,
    vence: extras.vence ?? plan?.fechaVisibleHasta ?? null,
    referencia: extras.referencia ?? null,
    garantia: extras.garantia ?? false,
    sinPermanencia: extras.sinPermanencia ?? false,
  };
}
