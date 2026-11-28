import { IDS_CATALOGO, PALETAS_POR_ID } from "./paletas.ts";

/**
 * Temas visuales del catálogo público.
 *
 * Este módulo es puro: lo usan la página pública (Server Component), el panel
 * de identidad y los tests. El tema del catálogo es una decisión del negocio,
 * NO la preferencia de quien lo visita.
 *
 * Fase 93: el conjunto sale de `IDS_CATALOGO` (fuente única en `paletas.ts`),
 * 5 paletas base + 7 estructuradas = 12. Los gradientes (`aurora`, `sunset`,
 * `viola`) quedan fuera del catálogo a propósito.
 */

export type TemaCatalogo = (typeof IDS_CATALOGO)[number];

export interface TemaCatalogoOpcion {
  id: TemaCatalogo;
  label: string;
  description: string;
}

export const TEMAS_CATALOGO: readonly TemaCatalogoOpcion[] = IDS_CATALOGO.map(
  (id) => {
    const paleta = PALETAS_POR_ID.get(id);
    return {
      id,
      label: paleta?.label ?? id,
      description: paleta?.descripcion ?? "",
    };
  },
);

export const TEMA_CATALOGO_DEFAULT: TemaCatalogo = "libreta";

export const MODOS_CATALOGO = [
  { id: "dia", label: "Día" },
  { id: "noche", label: "Noche" },
] as const;

export type ModoCatalogo = (typeof MODOS_CATALOGO)[number]["id"];

export const MODO_CATALOGO_DEFAULT: ModoCatalogo = "dia";

export function esModoCatalogo(valor: unknown): valor is ModoCatalogo {
  return valor === "dia" || valor === "noche";
}

export function normalizarModoCatalogo(valor: unknown): ModoCatalogo {
  return esModoCatalogo(valor) ? valor : MODO_CATALOGO_DEFAULT;
}

/**
 * Preferencia resuelta del catálogo: la del visitante manda si es válida; si
 * no, se usa la que eligió la dueña. Nunca se escribe en la configuración del
 * negocio desde el navegador del visitante.
 */
export function resolverModoCatalogo(
  modoNegocio: unknown,
  modoVisitante: unknown,
): ModoCatalogo {
  return esModoCatalogo(modoVisitante)
    ? modoVisitante
    : normalizarModoCatalogo(modoNegocio);
}

export function esTemaCatalogo(valor: unknown): valor is TemaCatalogo {
  return (
    typeof valor === "string" &&
    (IDS_CATALOGO as readonly string[]).includes(valor)
  );
}

/**
 * Normaliza el valor que llega de Supabase o de un formulario.
 * Un id desconocido o un gradiente cae en Libreta (fallback seguro).
 */
export function normalizarTemaCatalogo(valor: unknown): TemaCatalogo {
  return esTemaCatalogo(valor) ? valor : TEMA_CATALOGO_DEFAULT;
}
