import { linkWhatsappCompartir } from "./catalogo.ts";
import { datosDeCobro } from "./pagosInfo.ts";

/**
 * Reglas comerciales del modelo freemium de GADU Control.
 *
 * - Plan Gratis ($0/mes): hasta 30 productos activos, landing en vista previa
 *   (sin publicación pública) y revendedoras limitadas.
 * - Plan Pro ($25.000–$30.000 ARS/mes): landing pública, catálogo sin tope y
 *   sistema de revendedoras ampliado.
 *
 * Módulo puro (sin React ni Supabase) para poder testearlo con `node --test`.
 */

/** Tope de productos activos del Plan Gratis. */
export const LIMITE_PRODUCTOS_GRATIS = 30;

/** Precio mensual de referencia del Plan Pro (ARS). */
export const PLAN_PRO_PRECIO = {
  min: 25_000,
  max: 30_000,
  moneda: "ARS",
} as const;

export type MotivoPlanPro = "productos" | "landing" | "revendedoras" | "general";

export interface BeneficioPlanPro {
  titulo: string;
  detalle: string;
}

/** Beneficios que se listan en el modal de conversión. */
export const BENEFICIOS_PLAN_PRO: readonly BeneficioPlanPro[] = [
  {
    titulo: "Landing Page publicada",
    detalle:
      "Tu página oficial en gaducontrol.vercel.app/<tu-comercio>, lista para compartir en Instagram, WhatsApp y redes. Incluye código QR para descargar.",
  },
  {
    titulo: "Catálogo sin límites",
    detalle:
      "Se elimina el tope de 30 productos: cargá todo tu stock sin restricciones.",
  },
  {
    titulo: "Sistema de revendedoras",
    detalle:
      "Se habilitan y amplían los enlaces de venta con referencia ?ref= para que cada revendedora comparta con su atribución.",
  },
];

/** ¿Se puede sumar un producto más con el plan actual? */
export function puedeAgregarProducto(
  planPro: boolean,
  cantidadActual: number,
): boolean {
  if (planPro) return true;
  const total = Number.isFinite(cantidadActual)
    ? Math.max(0, Math.trunc(cantidadActual))
    : 0;
  return total < LIMITE_PRODUCTOS_GRATIS;
}

/** `12 / 30 productos usados` (o `12 productos · Plan Pro` si no hay tope). */
export function textoUsoProductos(
  planPro: boolean,
  cantidadActual: number,
): string {
  const total = Number.isFinite(cantidadActual)
    ? Math.max(0, Math.trunc(cantidadActual))
    : 0;
  if (planPro) {
    return `${total} ${total === 1 ? "producto" : "productos"} · Plan Pro`;
  }
  return `${total} / ${LIMITE_PRODUCTOS_GRATIS} productos usados`;
}

/** Título del modal según el punto de conversión. */
export function tituloPlanPro(motivo: MotivoPlanPro): string {
  switch (motivo) {
    case "productos":
      return "Llegaste al límite de 30 productos";
    case "landing":
      return "Publicá tu Landing Page con el Plan Pro";
    case "revendedoras":
      return "Ampliá tu sistema de revendedoras";
    default:
      return "Pasá al Plan Pro";
  }
}

/** Bajada del modal según el punto de conversión. */
export function bajadaPlanPro(motivo: MotivoPlanPro): string {
  switch (motivo) {
    case "productos":
      return "El Plan Gratis permite hasta 30 productos activos. Con el Plan Pro cargás productos ilimitados, publicás tu landing y liberás las revendedoras.";
    case "landing":
      return "Con el Plan Pro tu página web queda publicada y lista para compartir. Además liberás el catálogo sin límites y las revendedoras.";
    case "revendedoras":
      return "El Plan Pro amplía los enlaces de venta con referencia para tus revendedoras y suma landing pública y catálogo ilimitado.";
    default:
      return "Desbloqueá la landing pública, el catálogo sin límites y el sistema de revendedoras.";
  }
}

/**
 * Mensaje prearmado para activar el Plan Pro por WhatsApp.
 * Incluye el nombre del comercio si está disponible.
 */
export function mensajePlanProWhatsApp(
  nombreComercio?: string | null,
): string {
  const comercio = String(nombreComercio ?? "").trim();
  const base =
    "Hola Franco, quiero activar el Plan Pro de GADU Control para publicar mi Landing Page, liberar revendedoras y cargar más productos.";
  return comercio ? `${base} Mi comercio es ${comercio}.` : base;
}

/**
 * Link de WhatsApp para pedir el Plan Pro.
 *
 * Usa el WhatsApp comercial configurado (`NEXT_PUBLIC_WHATSAPP_COBRO`); si no
 * está configurado, abre WhatsApp sin destinatario para que la persona elija
 * el chat. Nunca inventa un número.
 */
export function linkPlanProWhatsApp(
  nombreComercio?: string | null,
  entorno: Record<string, string | undefined> = process.env,
): string {
  const mensaje = mensajePlanProWhatsApp(nombreComercio);
  const cobro = datosDeCobro(entorno);
  if (cobro.whatsapp) {
    const directo = linkWhatsappCompartir(mensaje);
    // `linkWhatsappCompartir` no fija destinatario; para el número comercial
    // armamos el wa.me con el teléfono normalizado.
    const numero = cobro.whatsapp.replace(/\D/g, "");
    if (numero) {
      return `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`;
    }
    return directo;
  }
  return linkWhatsappCompartir(mensaje);
}
