import {
  IDS_CATALOGO,
  PALETAS_POR_ID,
  tokensDesdePaleta,
  type TemaColor,
} from "./paletas.ts";
import { TEMAS_CATALOGO, type TemaCatalogo } from "./temaCatalogo.ts";

/**
 * Puente entre la paleta personal de la app y el tema del catálogo público.
 *
 * El tema de la libreta es **por dispositivo** (`localStorage`), mientras que
 * el del catálogo es **del negocio** (`negocios.tema_catalogo`). Desde la
 * Fase 93 el catálogo acepta 12 paletas (5 base + 7 estructuradas) y deja
 * afuera los 3 gradientes. Este módulo decide si la paleta elegida se puede
 * llevar al catálogo y, si no, explica por qué. No escribe nada.
 */

export interface PaletaCatalogo {
  id: TemaCatalogo;
  label: string;
  descripcion: string;
}

/** Las paletas que el catálogo acepta hoy (mismo conjunto que la base). */
export const PALETAS_HABILITADAS_CATALOGO: readonly PaletaCatalogo[] =
  TEMAS_CATALOGO.map((tema) => ({
    id: tema.id,
    label: tema.label,
    descripcion: tema.description,
  }));

export interface OpcionTemaCatalogo extends PaletaCatalogo {
  /** Muestras reales para el selector (Día y Noche), sin hex a mano. */
  paper: string;
  paperDark: string;
  accent: string;
  accentDark: string;
}

/**
 * Opciones listas para pintar el selector del catálogo con muestra Día|Noche.
 * Se derivan del mismo `tokensDesdePaleta` que el resto de la app.
 */
export const OPCIONES_TEMA_CATALOGO: readonly OpcionTemaCatalogo[] =
  PALETAS_HABILITADAS_CATALOGO.map(({ id, label, descripcion }) => {
    const paleta = PALETAS_POR_ID.get(id);
    if (!paleta) {
      throw new Error(`Paleta de catálogo sin semilla: ${id}`);
    }
    const dia = tokensDesdePaleta(paleta, "dia");
    const noche = tokensDesdePaleta(paleta, "noche");

    return {
      id,
      label,
      descripcion,
      paper: dia.paper,
      paperDark: noche.paper,
      accent: dia.accent,
      accentDark: noche.accent,
    };
  });

const IDS_HABILITADOS: ReadonlySet<string> = new Set(IDS_CATALOGO);

/** Lista legible: "Libreta, Noir, Tinta, Rosé o Bosque". */
export function listaPaletasCatalogo(): string {
  const labels = PALETAS_HABILITADAS_CATALOGO.map((paleta) => paleta.label);
  if (labels.length <= 1) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} o ${labels[labels.length - 1]}`;
}

/** ¿La paleta está habilitada para el catálogo público? */
export function esPaletaHabilitadaCatalogo(
  color: string,
): color is TemaCatalogo {
  return IDS_HABILITADOS.has(color);
}

/** Nombre visible de cualquier paleta (15) o, si no existe, el id crudo. */
export function etiquetaPaleta(color: string | null | undefined): string {
  const id = String(color ?? "");
  return PALETAS_POR_ID.get(id as TemaColor)?.label ?? (id || "la libreta");
}

export type EstadoPuente =
  | {
      estado: "disponible";
      /** Tema que se va a guardar en `negocios.tema_catalogo`. */
      tema: TemaCatalogo;
      label: string;
      /** Tema que el catálogo usa hoy. */
      actual: string;
    }
  | {
      estado: "no_habilitada";
      label: string;
      detalle: string;
    }
  | {
      estado: "ya_aplicado";
      label: string;
      detalle: string;
    };

/**
 * Clasifica la situación de la paleta elegida respecto del catálogo.
 *
 * - `disponible`: está entre las 12 y es distinta a la actual → se puede aplicar.
 * - `ya_aplicado`: el catálogo ya usa esa paleta.
 * - `no_habilitada`: sólo los 3 gradientes (`aurora`, `sunset`, `viola`) y los
 *   ids desconocidos. Se explica en vez de fallar.
 */
export function estadoPuenteCatalogo(
  color: string,
  temaActual: string,
): EstadoPuente {
  const label = etiquetaPaleta(color);

  if (!esPaletaHabilitadaCatalogo(color)) {
    return {
      estado: "no_habilitada",
      label,
      detalle:
        `«${label}» todavía no está habilitada en el catálogo público. ` +
        `Tu elección se mantiene sólo en este dispositivo.`,
    };
  }

  if (color === temaActual) {
    return {
      estado: "ya_aplicado",
      label,
      detalle: `El catálogo público ya usa «${label}».`,
    };
  }

  return {
    estado: "disponible",
    tema: color,
    label,
    actual: etiquetaPaleta(temaActual),
  };
}
