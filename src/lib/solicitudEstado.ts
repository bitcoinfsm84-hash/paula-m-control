/**
 * Estados y notas de las solicitudes de acceso (Fase 84).
 *
 * Módulo puro (sin React ni Supabase) para poder testearlo con `node --test`
 * y compartir una sola fuente entre la pantalla de Superadmin y la capa de
 * nube. Los valores coinciden con el `check` de `public.solicitudes_acceso`.
 */

export const ESTADOS_SOLICITUD = [
  "nuevo",
  "contactado",
  "convertido",
  "descartado",
] as const;

export type EstadoSolicitud = (typeof ESTADOS_SOLICITUD)[number];

/** Mismo tope que valida la RPC `actualizar_solicitud_acceso`. */
export const NOTAS_MAX = 500;

export const ETIQUETA_ESTADO: Record<EstadoSolicitud, string> = {
  nuevo: "Nuevo",
  contactado: "Contactado",
  convertido: "Convertido",
  descartado: "Descartado",
};

export function esEstadoSolicitud(valor: unknown): valor is EstadoSolicitud {
  return (
    typeof valor === "string" &&
    (ESTADOS_SOLICITUD as readonly string[]).includes(valor)
  );
}

/**
 * Normaliza notas: recorta espacios, `""` pasa a `null` (borrar) y corta a
 * `NOTAS_MAX`. Un valor no-string devuelve `null`.
 */
export function normalizarNotas(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim().slice(0, NOTAS_MAX);
  return limpio ? limpio : null;
}

/** ¿El borrador difiere de lo guardado? (comparando ya normalizado) */
export function notasCambiaron(
  original: string | null,
  borrador: string,
): boolean {
  return normalizarNotas(original) !== normalizarNotas(borrador);
}
