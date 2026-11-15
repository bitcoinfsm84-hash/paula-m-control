/**
 * Temas visuales del catálogo público.
 *
 * Este módulo es puro: lo usan la página pública (Server Component), el panel
 * de identidad y los tests. El tema del catálogo es una decisión del negocio,
 * NO la preferencia de quien lo visita.
 */

export const TEMAS_CATALOGO = [
  {
    id: "libreta",
    label: "Libreta",
    description: "Papel cálido, verde tinta y serif",
  },
  {
    id: "noir",
    label: "Noir",
    description: "Negro profundo, dorado y marfil",
  },
  {
    id: "tinta",
    label: "Tinta",
    description: "Azul marino, gris y papel frío",
  },
  {
    id: "rose",
    label: "Rosé",
    description: "Rosa suave, vino y elegancia",
  },
  {
    id: "bosque",
    label: "Bosque",
    description: "Oliva, tierra y madera",
  },
] as const;

export type TemaCatalogo = (typeof TEMAS_CATALOGO)[number]["id"];

export const TEMA_CATALOGO_DEFAULT: TemaCatalogo = "libreta";

export function esTemaCatalogo(valor: unknown): valor is TemaCatalogo {
  return (
    typeof valor === "string" &&
    TEMAS_CATALOGO.some((tema) => tema.id === valor)
  );
}

/** Normaliza el valor que llega de Supabase o de un formulario. */
export function normalizarTemaCatalogo(valor: unknown): TemaCatalogo {
  return esTemaCatalogo(valor) ? valor : TEMA_CATALOGO_DEFAULT;
}
