import { PLAN_FREEMIUM } from "./planesComerciales.ts";
import { linkWhatsappCompartir } from "./catalogo.ts";
import { datosDeCobro } from "./pagosInfo.ts";
import { LIMITE_ILIMITADO } from "./suscripcion.ts";

/**
 * Reglas de límites y upgrade del modelo Freemium / Pro / Premium.
 *
 * - Freemium: 30 productos, 1 empleado, 1 revendedor.
 * - Pro: 100 productos, 2 empleados, 2 revendedores + landing + QR.
 * - Premium: 1.000 productos, 10 empleados, 10 revendedores + landing + QR.
 *
 * La fuente de los topes es `planesComerciales.ts` / `planes` en Supabase.
 * Este módulo solo resuelve textos y links de upgrade.
 */

export const LIMITE_PRODUCTOS_FREEMIUM = PLAN_FREEMIUM.limiteProductos;

export type MotivoUpgrade =
  | "productos"
  | "landing"
  | "revendedoras"
  | "general";

export type PlanUpgrade = "pro" | "premium";

export interface BeneficioUpgrade {
  titulo: string;
  detalle: string;
}

export const PRECIOS_PLAN = {
  pro: 35_000,
  premium: 70_000,
  moneda: "ARS",
} as const;

export const BENEFICIOS_PRO: readonly BeneficioUpgrade[] = [
  {
    titulo: "Hasta 100 productos",
    detalle: "Cargá 100 productos activos en tu catálogo.",
  },
  {
    titulo: "Hasta 2 empleados y 2 revendedores",
    detalle: "Sumá dos personas de cada rol a tu equipo.",
  },
  {
    titulo: "Landing publicada + QR",
    detalle:
      "Tu página web oficial con 3 temas y 2 diseños, lista para compartir y con QR descargable.",
  },
];

export const BENEFICIOS_PREMIUM: readonly BeneficioUpgrade[] = [
  {
    titulo: "Hasta 1.000 productos",
    detalle: "Escalá el catálogo sin preocuparte por el tope.",
  },
  {
    titulo: "Hasta 10 empleados y 10 revendedores",
    detalle: "Equipo completo con todos los roles.",
  },
  {
    titulo: "Landing con catálogo completo de temas y diseños",
    detalle:
      "12 temas y 4 diseños para que tu página no se parezca a las demás, más QR descargable.",
  },
];

/** Tope de productos del plan; si no hay dato, cae al tope Freemium. */
export function limiteProductosDe(
  plan?: { limiteProductos?: number | null } | null,
): number {
  const valor = Number(plan?.limiteProductos);
  return Number.isFinite(valor) && valor >= 0
    ? Math.trunc(valor)
    : LIMITE_PRODUCTOS_FREEMIUM;
}

/**
 * Tope de productos a partir de la suscripción completa.
 *
 * Founder/Lifetime y los límites ilimitados tienen prioridad absoluta: se les
 * asigna el cupo máximo real, igual que el trigger SQL (sin tope).
 */
export function limiteProductosDeSuscripcion(
  suscripcion?:
    | {
        esLifetime?: boolean;
        limitesIlimitados?: boolean;
        limites?: { productos?: number | null } | null;
        plan?: { limiteProductos?: number | null } | null;
      }
    | null,
): number {
  if (!suscripcion) return LIMITE_PRODUCTOS_FREEMIUM;
  if (suscripcion.esLifetime === true || suscripcion.limitesIlimitados === true) {
    return LIMITE_ILIMITADO;
  }
  const productos = Number(suscripcion.limites?.productos);
  if (Number.isFinite(productos) && productos >= 0) {
    return Math.trunc(productos);
  }
  return limiteProductosDe(suscripcion.plan);
}

/** ¿Se puede sumar un producto más con el tope actual? */
export function puedeAgregarProducto(
  limite: number,
  cantidadActual: number,
): boolean {
  const tope = Number.isFinite(limite) && limite >= 0
    ? Math.trunc(limite)
    : LIMITE_PRODUCTOS_FREEMIUM;
  const total = Number.isFinite(cantidadActual)
    ? Math.max(0, Math.trunc(cantidadActual))
    : 0;
  return total < tope;
}

/** `12 / 100 productos usados` o `1.000 productos · Premium`. */
export function textoUsoProductos(
  limite: number,
  cantidadActual: number,
  planNombre?: string | null,
): string {
  const tope = Number.isFinite(limite) && limite >= 0
    ? Math.trunc(limite)
    : LIMITE_PRODUCTOS_FREEMIUM;
  const total = Number.isFinite(cantidadActual)
    ? Math.max(0, Math.trunc(cantidadActual))
    : 0;
  const plan = String(planNombre ?? "").trim();
  if (plan && plan.toLowerCase() !== "freemium") {
    return `${total} ${total === 1 ? "producto" : "productos"} · ${plan}`;
  }
  return `${total} / ${tope} productos usados`;
}

/** Título del modal según el punto de conversión. */
export function tituloUpgrade(motivo: MotivoUpgrade): string {
  switch (motivo) {
    case "productos":
      return "Llegaste al tope de productos";
    case "landing":
      return "Publicá tu Landing Page";
    case "revendedoras":
      return "Sumá más revendedoras";
    default:
      return "Pasá a Pro o Premium";
  }
}

/** Bajada del modal según el punto de conversión. */
export function bajadaUpgrade(motivo: MotivoUpgrade): string {
  switch (motivo) {
    case "productos":
      return "Tu plan actual tiene un tope de productos. Con Pro o Premium cargás más y además liberás la landing con QR.";
    case "landing":
      return "Pro y Premium publican tu página web oficial con datos del negocio, ubicación, redes, link al catálogo y QR descargable.";
    case "revendedoras":
      return "Pro y Premium amplían los enlaces de venta con referencia y la cantidad de revendedoras del equipo.";
    default:
      return "Desbloqueá más productos, más equipo y la landing pública con QR.";
  }
}

/** Mensaje prearmado para activar un plan por WhatsApp. */
export interface OpcionesMensajeUpgrade {
  alias?: string | null;
  linkSuperadmin?: string | null;
  /** Texto base editable desde Superadmin; vacío = mensaje estándar. */
  mensajeBase?: string | null;
}

export function mensajeUpgradeWhatsApp(
  plan: PlanUpgrade,
  nombreComercio?: string | null,
  opciones: OpcionesMensajeUpgrade = {},
): string {
  const comercio = String(nombreComercio ?? "").trim();
  const nombrePlan = plan === "premium" ? "Premium" : "Pro";
  const baseEstandar = `Hola Franco, quiero activar el Plan ${nombrePlan} de GADU Control para cargar más productos, ampliar mi equipo y publicar mi Landing Page con QR.`;
  const basePersonalizada = String(opciones.mensajeBase ?? "").trim();
  const base = basePersonalizada || baseEstandar;
  const partes = [base];
  if (comercio) partes.push(`Mi comercio es ${comercio}.`);

  const alias = String(opciones.alias ?? "").trim();
  if (alias) partes.push(`Transferí el pago al alias ${alias}.`);

  const link = String(opciones.linkSuperadmin ?? "").trim();
  if (link) partes.push(`Link de activación: ${link}`);

  return partes.join(" ");
}

/**
 * Link interno de Superadmin con el negocio y el plan precargados.
 * El query param no autoriza nada: la ruta sigue protegida por rol.
 */
export function linkActivacionSuperadmin(
  negocioId: string | null | undefined,
  plan: PlanUpgrade,
  baseUrl?: string | null,
): string | null {
  const id = String(negocioId ?? "").trim();
  if (!id) return null;
  const base = String(baseUrl ?? "").trim().replace(/\/+$/, "");
  return `${base}/superadmin/negocios/${encodeURIComponent(id)}?plan=${plan}&origen=activacion`;
}

/**
 * Link de WhatsApp para pedir un plan. Usa el WhatsApp comercial configurado
 * (`NEXT_PUBLIC_WHATSAPP_COBRO`) o el que se pase en `opciones.whatsapp`; si no
 * está, abre WhatsApp sin destinatario.
 */
export interface OpcionesLinkUpgrade extends OpcionesMensajeUpgrade {
  whatsapp?: string | null;
}

export function linkUpgradeWhatsApp(
  plan: PlanUpgrade,
  nombreComercio?: string | null,
  entorno: Record<string, string | undefined> = process.env,
  opciones: OpcionesLinkUpgrade = {},
): string {
  const mensaje = mensajeUpgradeWhatsApp(plan, nombreComercio, opciones);
  const cobro = datosDeCobro(entorno);
  const whatsapp = String(opciones.whatsapp ?? cobro.whatsapp ?? "").trim();
  if (whatsapp) {
    const numero = whatsapp.replace(/\D/g, "");
    if (numero) {
      return `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`;
    }
  }
  return linkWhatsappCompartir(mensaje);
}
