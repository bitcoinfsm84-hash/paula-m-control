// Import relativo con extensión `.ts` a propósito: este módulo también corre
// con `node --test`, que no resuelve el alias `@/` (misma decisión que
// `lib/catalogo.ts`). Next/TS lo aceptan por `allowImportingTsExtensions`.
import { SLUG_MAX, slugValido } from "./negocio.ts";

/**
 * Textos y validaciones puras del onboarding "Crear mi negocio" (Fase 3-A).
 *
 * Vive separado del componente para poder testearlo con `node --test` sin
 * arrastrar React. No reimplementa las reglas de slug: usa `slugValido` de
 * `lib/negocio.ts` y solo traduce el resultado a mensajes para la persona.
 */

/** Resultado mínimo de `crearMiNegocio` que necesita la UI para hablar. */
export interface ResultadoAltaParaMensaje {
  motivo?: string | null;
  error?: string | null;
}

/** Error local del campo "link público"; `null` si está listo para enviar. */
export function errorSlugFormulario(
  valor: string | null | undefined,
): string | null {
  const slug = (valor ?? "").trim();

  if (!slug) return "Elegí el link de tu catálogo.";
  if (!slugValido(slug)) {
    return `El link solo puede tener minúsculas, números y guiones (máx. ${SLUG_MAX}).`;
  }
  return null;
}

/** Traduce el `motivo` de `crearMiNegocio` a un mensaje accionable. */
export function mensajeErrorAlta(
  resultado: ResultadoAltaParaMensaje,
): string {
  switch (resultado.motivo) {
    case "slug_duplicado":
      return "Ese link ya está en uso. Probá con otro.";
    case "sin_sesion":
      return "Se venció la sesión: volvé a iniciar sesión.";
    case "sin_sql":
      return "Falta aplicar el SQL de la base (negocios y roles) en Supabase. Sin eso no se puede crear el negocio: pedile a quien administra la base que lo aplique y volvé a intentar.";
    default:
      return (
        (resultado.error ?? "").trim() ||
        "No pudimos crear tu negocio. Probá de nuevo en unos segundos."
      );
  }
}

/**
 * Descripción del toast de éxito. Avisa cuando el catálogo público todavía no
 * se puede activar porque falta el SQL de la Fase 2.1.
 */
export function mensajeExitoAlta(
  sinCatalogo: boolean,
  slug: string | null | undefined,
): string {
  const base = "Tu negocio ya está creado. Te llevamos a tu libreta…";

  if (sinCatalogo) {
    return `${base} El catálogo público se activa cuando se aplique el SQL de la Fase 2.1 en Supabase.`;
  }

  const link = (slug ?? "").trim();
  if (!link) return `${base} Ya podés cargar tus primeros productos.`;

  return `${base} Tu catálogo público queda en /catalogo/${link}.`;
}
