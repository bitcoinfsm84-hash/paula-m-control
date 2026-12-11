import type { EstadoSuscripcion } from "@/lib/suscripcion";

/**
 * Helpers de presentación de la suscripción (Fase 4).
 *
 * Puros y sin React: los usan la pantalla "Mi suscripción", el panel de equipo
 * y los tests con `node --test`. No reimplementan reglas de negocio: solo
 * traducen números/estados a lo que se muestra.
 */

export type TonoEstadoSuscripcion = "accent" | "amber" | "danger" | "neutral";
export type TonoUso = "accent" | "amber";

/** Tono del badge de estado: trial ámbar, activa verde, vencida roja. */
export function tonoEstadoSuscripcion(
  estado: EstadoSuscripcion | null | undefined,
): TonoEstadoSuscripcion {
  if (estado === "trial") return "amber";
  if (estado === "activo") return "accent";
  if (estado === "vencido") return "danger";
  if (estado === "cancelado") return "neutral";
  return "neutral";
}

function numeroNoNegativo(valor: number | null | undefined): number {
  if (!Number.isFinite(valor)) return 0;
  return Math.max(0, Math.trunc(valor as number));
}

/**
 * "2/3" para el uso compacto del plan. Si todavía no hay límite (sin datos del
 * plan), devuelve solo el uso para no inventar un denominador.
 */
export function textoUso(
  usados: number | null | undefined,
  limite: number | null | undefined,
): string {
  const uso = numeroNoNegativo(usados);

  if (!Number.isFinite(limite) || limite === null || limite === undefined) {
    return `${uso}`;
  }

  return `${uso}/${numeroNoNegativo(limite)}`;
}

/** 0..1 para la barra de uso. Sin límite o límite 0 => 0 (no hay barra). */
export function porcentajeUso(
  usados: number | null | undefined,
  limite: number | null | undefined,
): number {
  if (!Number.isFinite(limite) || !limite || limite <= 0) return 0;
  return Math.min(1, numeroNoNegativo(usados) / limite);
}

/** La barra se pone ámbar cuando se llegó al tope del plan. */
export function tonoUso(
  usados: number | null | undefined,
  limite: number | null | undefined,
): TonoUso {
  if (!Number.isFinite(limite) || !limite || limite <= 0) return "accent";
  return numeroNoNegativo(usados) >= limite ? "amber" : "accent";
}
