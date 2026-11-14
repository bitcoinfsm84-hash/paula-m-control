/**
 * Estado de la tarjeta "Catálogo público" del panel privado.
 *
 * Módulo puro a propósito: no toca React, Supabase ni Dexie. La tarjeta solo
 * dibuja lo que decide esta función, y así los estados por rol se testean en
 * `node --test` sin navegador.
 */

export type EstadoCatalogoPanel = "listo" | "sin-slug" | "superadmin";

export interface EntradaCatalogoPanel {
  /** Slug del negocio (`/catalogo/<slug>`). `null` si la Fase 2.1 no corrió. */
  slug: string | null | undefined;
  /** Teléfono del negocio (si falta, el catálogo se ve sin botones de WhatsApp). */
  telefono?: string | null;
  /** Soporte de la plataforma: no tiene catálogo propio. */
  esSuperadmin?: boolean;
  /** Falta el SQL multi-tenant (aviso distinto al de la Fase 2.1). */
  sinMigracion?: boolean;
}

export interface AvisoCatalogoPanel {
  tono: "info" | "amber";
  texto: string;
}

export interface VistaCatalogoPanel {
  estado: EstadoCatalogoPanel;
  /** ¿Se puede ver/copiar el link? */
  habilitado: boolean;
  /** Slug limpio (sin espacios), o `null` si no hay link público. */
  slug: string | null;
  avisos: AvisoCatalogoPanel[];
}

const AVISO_SUPERADMIN =
  "Una cuenta de soporte no tiene catálogo propio: cada negocio comparte el suyo desde su panel de Cuenta.";

const AVISO_SIN_MIGRACION =
  "Todavía no está el link público del catálogo. Aplicá el SQL multi-tenant y el de la Fase 2.1 en Supabase; cuando estén, el link aparece acá solo.";

const AVISO_SIN_SLUG =
  "Falta aplicar el SQL de la Fase 2.1 en Supabase. Cuando esté, el link público aparece acá solo. Si ya lo aplicaste, pedile a soporte que revise el slug del negocio.";

const AVISO_SIN_TELEFONO =
  "El catálogo se ve, pero los botones de WhatsApp no aparecen hasta cargar el teléfono del negocio en Ajustes.";

/**
 * Decide el estado de la tarjeta y sus avisos.
 *
 * Orden de prioridad:
 * 1. Superadmin: nunca tiene catálogo propio.
 * 2. Sin slug: falta el SQL de la Fase 2.1 (o el negocio todavía no lo tiene).
 * 3. Listo: se puede abrir y copiar el link; si no hay teléfono, se avisa que
 *    los botones de WhatsApp del catálogo no van a aparecer.
 */
export function vistaCatalogoPanel(
  entrada: EntradaCatalogoPanel,
): VistaCatalogoPanel {
  if (entrada.esSuperadmin) {
    return {
      estado: "superadmin",
      habilitado: false,
      slug: null,
      avisos: [{ tono: "info", texto: AVISO_SUPERADMIN }],
    };
  }

  const slug = entrada.slug?.trim() ? entrada.slug.trim() : null;
  if (!slug) {
    return {
      estado: "sin-slug",
      habilitado: false,
      slug: null,
      avisos: [
        {
          tono: "amber",
          texto: entrada.sinMigracion ? AVISO_SIN_MIGRACION : AVISO_SIN_SLUG,
        },
      ],
    };
  }

  const avisos: AvisoCatalogoPanel[] = [];
  if (!entrada.telefono?.trim()) {
    avisos.push({ tono: "info", texto: AVISO_SIN_TELEFONO });
  }

  return { estado: "listo", habilitado: true, slug, avisos };
}
