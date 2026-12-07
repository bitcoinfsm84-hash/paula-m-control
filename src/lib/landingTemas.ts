import {
  aHex,
  aRgb,
  IDS_CATALOGO,
  mezclar,
  PALETAS_POR_ID,
  tokensDesdePaleta,
} from "./paletas.ts";

/**
 * Temas y diseños disponibles para la landing del comercio.
 *
 * Los temas reutilizan las 12 paletas habilitadas del catálogo (`IDS_CATALOGO`).
 * Los diseños son variantes de composición de la misma página.
 *
 * Regla comercial:
 *  - Freemium: 1 tema base y 1 diseño base (solo vista previa).
 *  - Pro: subconjunto limitado (3 temas × 2 diseños).
 *  - Premium: catálogo completo (12 temas × 6 diseños).
 *
 * Módulo puro para poder usarlo en Server Components, en el backoffice y en
 * `node --test`.
 */

export const TEMAS_LANDING = IDS_CATALOGO;
export type TemaLanding = (typeof IDS_CATALOGO)[number];

export const DISENOS_LANDING = [
  "clasico",
  "editorial",
  "minimal",
  "vidriera",
  "tienda",
  "web",
] as const;
export type DisenoLanding = (typeof DISENOS_LANDING)[number];

export const TEMA_LANDING_DEFAULT: TemaLanding = "libreta";
export const DISENO_LANDING_DEFAULT: DisenoLanding = "clasico";

/** Variantes armónicas de un mismo tema: original, suave y profunda. */
export const VARIANTES_TEMA_LANDING = 3;
export const ETIQUETAS_VARIANTE = [
  "Original",
  "Suave",
  "Profunda",
] as const;

export function normalizarTemaVariante(valor: unknown): number {
  const numero = typeof valor === "number" ? valor : Number(valor);
  if (!Number.isFinite(numero)) return 0;
  return Math.min(
    VARIANTES_TEMA_LANDING - 1,
    Math.max(0, Math.trunc(numero)),
  );
}

export function etiquetaVarianteTema(valor: unknown): string {
  return ETIQUETAS_VARIANTE[normalizarTemaVariante(valor)] ?? "Original";
}

export interface TemaLandingOpcion {
  id: TemaLanding;
  label: string;
  description: string;
}

export interface DisenoLandingOpcion {
  id: DisenoLanding;
  label: string;
  description: string;
}

export const OPCIONES_TEMA_LANDING: readonly TemaLandingOpcion[] =
  TEMAS_LANDING.map((id) => {
    const paleta = PALETAS_POR_ID.get(id);
    return {
      id,
      label: paleta?.label ?? id,
      description: paleta?.descripcion ?? "",
    };
  });

export const OPCIONES_DISENO_LANDING: readonly DisenoLandingOpcion[] = [
  {
    id: "clasico",
    label: "Clásico",
    description: "Portada con foto, datos y productos destacados.",
  },
  {
    id: "editorial",
    label: "Editorial",
    description: "Titular grande, mucho aire y foco en la historia.",
  },
  {
    id: "minimal",
    label: "Minimal",
    description: "Compacto y directo al catálogo.",
  },
  {
    id: "vidriera",
    label: "Vidriera",
    description: "Productos primero, datos del local al final.",
  },
  {
    id: "tienda",
    label: "Tienda",
    description: "Portada comercial y productos destacados.",
  },
  {
    id: "web",
    label: "Web / Servicios",
    description: "Presentación de servicios, horarios y contacto.",
  },
];

/** Temas que puede elegir un plan; el Founder tiene todos. */
export function temasPermitidos(
  plan?: { temasLanding?: readonly string[] | null } | null,
  esFounder = false,
): TemaLanding[] {
  if (esFounder) return [...TEMAS_LANDING];
  const crudos = plan?.temasLanding;
  if (!Array.isArray(crudos) || crudos.length === 0) {
    return [TEMA_LANDING_DEFAULT];
  }
  const validos = crudos.filter((id): id is TemaLanding =>
    (TEMAS_LANDING as readonly string[]).includes(id),
  );
  return validos.length > 0 ? validos : [TEMA_LANDING_DEFAULT];
}

/** Diseños que puede elegir un plan; el Founder tiene todos. */
export function disenosPermitidos(
  plan?: { disenosLanding?: readonly string[] | null } | null,
  esFounder = false,
): DisenoLanding[] {
  if (esFounder) return [...DISENOS_LANDING];
  const crudos = plan?.disenosLanding;
  if (!Array.isArray(crudos) || crudos.length === 0) {
    return [DISENO_LANDING_DEFAULT];
  }
  const validos = crudos.filter((id): id is DisenoLanding =>
    (DISENOS_LANDING as readonly string[]).includes(id),
  );
  return validos.length > 0 ? validos : [DISENO_LANDING_DEFAULT];
}

export function esTemaLanding(valor: unknown): valor is TemaLanding {
  return (
    typeof valor === "string" &&
    (TEMAS_LANDING as readonly string[]).includes(valor)
  );
}

export function esDisenoLanding(valor: unknown): valor is DisenoLanding {
  return (
    typeof valor === "string" &&
    (DISENOS_LANDING as readonly string[]).includes(valor)
  );
}

export function normalizarTemaLanding(valor: unknown): TemaLanding {
  return esTemaLanding(valor) ? valor : TEMA_LANDING_DEFAULT;
}

export function normalizarDisenoLanding(valor: unknown): DisenoLanding {
  return esDisenoLanding(valor) ? valor : DISENO_LANDING_DEFAULT;
}

/** ¿El plan puede publicar la landing? Pro, Premium y Founder sí. */
export function planLiberaLanding(
  plan?: { liberaLanding?: boolean } | null,
  esFounder = false,
): boolean {
  return esFounder || plan?.liberaLanding === true;
}

function hexATriple(hex: string): string {
  const limpio = hex.replace("#", "");
  if (limpio.length !== 6) return "0 0 0";
  const r = Number.parseInt(limpio.slice(0, 2), 16);
  const g = Number.parseInt(limpio.slice(2, 4), 16);
  const b = Number.parseInt(limpio.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

/**
 * Variables CSS (formato `R G B`, el que consume Tailwind) para pintar la
 * landing con el tema elegido. Es puro: sirve en servidor y cliente.
 */
export function cssVarsTemaLanding(
  tema: unknown,
  modo: "dia" | "noche" = "dia",
  temaVariante: unknown = 0,
): Record<string, string> {
  const id = normalizarTemaLanding(tema);
  const paleta = PALETAS_POR_ID.get(id);
  if (!paleta) return {};
  const t = tokensDesdePaleta(paleta, modo);
  const variante = normalizarTemaVariante(temaVariante);

  const mezcla = (a: string, b: string, cantidad: number) =>
    aHex(mezclar(aRgb(a), aRgb(b), cantidad));

  let paper = t.paper;
  let surface = t.surface;
  let surface2 = t.surface2;
  let accentSoft = t.accentSoft;

  if (variante === 1) {
    // Más aire: superficies cercanas al papel, sin tocar tinta ni acento.
    paper = mezcla(t.paper, t.surface, 0.08);
    surface = mezcla(t.surface, t.paper, 0.16);
    surface2 = mezcla(t.surface2, t.surface, 0.14);
    accentSoft = mezcla(t.accentSoft, t.surface, 0.18);
  } else if (variante === 2) {
    // Más presencia: profundiza el material, mantiene el acento intacto.
    paper = mezcla(t.paper, t.ink, 0.04);
    surface = mezcla(t.surface, t.ink, 0.06);
    surface2 = mezcla(t.surface2, t.ink, 0.08);
    accentSoft = mezcla(t.accentSoft, t.accent, 0.14);
  }

  return {
    "--paper": hexATriple(paper),
    "--surface": hexATriple(surface),
    "--surface-2": hexATriple(surface2),
    "--ink": hexATriple(t.ink),
    "--ink-2": hexATriple(t.ink2),
    "--ink-3": hexATriple(t.ink3),
    "--line": hexATriple(t.line),
    "--line-strong": hexATriple(t.lineStrong),
    "--accent": hexATriple(t.accent),
    "--accent-ink": hexATriple(t.accentInk),
    "--accent-soft": hexATriple(accentSoft),
    "--amber": hexATriple(t.amber),
    "--amber-soft": hexATriple(accentSoft),
    "--secondary": hexATriple(t.secondary),
    "--secondary-soft": hexATriple(t.secondarySoft),
    "--secondary-ink": hexATriple(t.secondaryInk),
  };
}

export interface MuestraTemaLanding {
  /** Fondo principal del tema, en formato `R G B`. */
  paper: string;
  /** Superficie secundaria, para separar bloques. */
  surface: string;
  /** Color de acento de la marca. */
  accent: string;
  /** Tinta principal, para texto. */
  ink: string;
}

/**
 * Muestra cromática estable de un tema para los botones del editor.
 * Usa los mismos tokens día/noche que la landing real.
 */
export function muestraTemaLanding(
  tema: unknown,
  modo: "dia" | "noche" = "dia",
  temaVariante: unknown = 0,
): MuestraTemaLanding {
  const vars = cssVarsTemaLanding(tema, modo, temaVariante);
  return {
    paper: vars["--paper"] ?? "255 255 255",
    surface: vars["--surface"] ?? "240 240 240",
    accent: vars["--accent"] ?? "40 40 40",
    ink: vars["--ink"] ?? "20 20 20",
  };
}
