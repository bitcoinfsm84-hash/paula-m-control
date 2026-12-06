/**
 * Helpers puros de la landing pública del comercio (`/<slug>`).
 *
 * La landing es la página web oficial del comercio: portada, logo, descripción,
 * horarios, dirección con mapa, WhatsApp, redes y productos destacados.
 *
 * Regla freemium: editar y ver la vista previa es gratis para todos; publicar
 * la URL pública requiere Plan Pro (lo decide el SQL `landing_publica`).
 *
 * Módulo puro (sin React ni Supabase) para testear con `node --test`.
 */

import { linkWhatsapp } from "./catalogo.ts";
import {
  normalizarDisenoLanding,
  normalizarTemaLanding,
} from "./landingTemas.ts";

export interface LandingConfig {
  /** Tema visual de la landing (id de paleta). */
  tema: string;
  /** Diseño/composición de la landing. */
  diseno: string;
  /** URL de la imagen de portada. */
  portadaUrl: string;
  /** Texto de presentación del comercio. */
  descripcion: string;
  /** Horarios de atención en texto libre. */
  horarios: string;
  /** Dirección física. */
  direccion: string;
  /** URL de Google Maps (u otro mapa) para "Cómo llegar". */
  mapaUrl: string;
  /** WhatsApp de contacto del comercio (sólo este canal público). */
  whatsapp: string;
  /** Instagram (usuario o URL). */
  instagram: string;
  /** Facebook (usuario o URL). */
  facebook: string;
  /** Logo del comercio (puede ser el mismo de `negocios.logo_url`). */
  logoUrl: string;
  /** IDs de productos destacados (máximo 12). */
  destacados: string[];
}

export interface ProductoLanding {
  id: string;
  nombre: string;
  slug: string | null;
  categoria: string | null;
  descripcion: string | null;
  precio_venta: number;
  precio_oferta: number | null;
  precio_cuotas: number | null;
  cantidad_cuotas: number | null;
  imagen_url: string | null;
}

export interface LandingPublica extends LandingConfig {
  negocioId: string;
  nombreNegocio: string;
  slug: string;
  telefono: string | null;
  instagramUrl: string | null;
  catalogoUrl: string;
  productos: ProductoLanding[];
}

export const LANDING_MAX_DESTACADOS = 12;

export const LANDING_VACIA: LandingConfig = {
  tema: "libreta",
  diseno: "clasico",
  portadaUrl: "",
  descripcion: "",
  horarios: "",
  direccion: "",
  mapaUrl: "",
  whatsapp: "",
  instagram: "",
  facebook: "",
  logoUrl: "",
  destacados: [],
};

/** Texto de presentación por defecto cuando el comercio no cargó uno. */
export function descripcionLanding(
  nombre: string | null | undefined,
  descripcion: string | null | undefined,
): string {
  const propia = String(descripcion ?? "").trim();
  if (propia) return propia;
  const comercio = String(nombre ?? "").trim();
  return comercio
    ? `Bienvenido a ${comercio}. Mirá el catálogo y consultanos por WhatsApp.`
    : "Mirá el catálogo y consultanos por WhatsApp.";
}

/** Normaliza un texto corto (sin controles/HTML, espacios simples). */
export function textoSeguro(
  valor: unknown,
  maximo = 300,
): string {
  return String(valor ?? "")
    .replace(/[\u0000-\u001f\u007f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maximo);
}

/** Normaliza una URL http(s); devuelve "" si no es válida. */
export function urlSegura(valor: unknown, maximo = 2000): string {
  const texto = String(valor ?? "").trim().slice(0, maximo);
  if (!texto) return "";
  if (!/^https?:\/\//i.test(texto)) return "";
  try {
    const url = new URL(texto);
    return url.protocol === "http:" || url.protocol === "https:" ? texto : "";
  } catch {
    return "";
  }
}

/** Convierte un usuario de Instagram en URL (acepta @usuario o URL completa). */
export function urlInstagram(valor: unknown): string {
  const texto = textoSeguro(valor, 200);
  if (!texto) return "";
  if (/^https?:\/\//i.test(texto)) return urlSegura(texto);
  const usuario = texto.replace(/^@+/, "").replace(/[^a-zA-Z0-9._]/g, "");
  return usuario ? `https://www.instagram.com/${usuario}` : "";
}

/** Convierte un usuario de Facebook en URL (acepta URL completa). */
export function urlFacebook(valor: unknown): string {
  const texto = textoSeguro(valor, 200);
  if (!texto) return "";
  if (/^https?:\/\//i.test(texto)) return urlSegura(texto);
  const usuario = texto.replace(/^@+/, "").replace(/[^a-zA-Z0-9._-]/g, "");
  return usuario ? `https://www.facebook.com/${usuario}` : "";
}

/** Normaliza los IDs de productos destacados (UUIDs únicos, máximo 12). */
export function normalizarDestacados(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  const vistos = new Set<string>();
  const salida: string[] = [];
  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  for (const item of valor) {
    const id = String(item ?? "").trim();
    if (!uuid.test(id)) continue;
    const clave = id.toLowerCase();
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    salida.push(id);
    if (salida.length >= LANDING_MAX_DESTACADOS) break;
  }
  return salida;
}

/** Sanitiza la configuración que llega de un formulario antes de guardarla. */
export function normalizarLandingConfig(
  valor: Partial<LandingConfig> | null | undefined,
): LandingConfig {
  return {
    tema: normalizarTemaLanding(valor?.tema),
    diseno: normalizarDisenoLanding(valor?.diseno),
    portadaUrl: urlSegura(valor?.portadaUrl),
    descripcion: textoSeguro(valor?.descripcion, 600),
    horarios: textoSeguro(valor?.horarios, 300),
    direccion: textoSeguro(valor?.direccion, 300),
    mapaUrl: urlSegura(valor?.mapaUrl),
    whatsapp: textoSeguro(valor?.whatsapp, 40),
    instagram: textoSeguro(valor?.instagram, 200),
    facebook: textoSeguro(valor?.facebook, 200),
    logoUrl: urlSegura(valor?.logoUrl),
    destacados: normalizarDestacados(valor?.destacados),
  };
}

/** Mensaje limpio de consulta desde la landing (sin link ni combos). */
export function mensajeLanding(nombreComercio?: string | null): string {
  const nombre = String(nombreComercio ?? "").trim();
  return nombre
    ? `¡Hola! Vi la página web de ${nombre} y quería hacer una consulta.`
    : "¡Hola! Vi tu página web y quería hacer una consulta.";
}

/** Mensaje limpio de consulta por un producto (sin link ni descuentos). */
export function mensajeProductoLanding(nombreProducto: string): string {
  return `¡Hola! Vi el producto ${String(nombreProducto ?? "").trim()} en tu página y me interesa.`;
}

/** Link de WhatsApp del comercio para la landing. */
export function linkWhatsappLanding(
  telefono: string | null | undefined,
  nombreComercio?: string | null,
): string | null {
  return linkWhatsapp(telefono, mensajeLanding(nombreComercio));
}

/** Link de WhatsApp por un producto de la landing. */
export function linkWhatsappProductoLanding(
  telefono: string | null | undefined,
  nombreProducto: string,
): string | null {
  return linkWhatsapp(telefono, mensajeProductoLanding(nombreProducto));
}

/** ¿La landing tiene lo mínimo para verse bien publicada? */
export function landingCompleta(config: LandingConfig): boolean {
  return Boolean(
    config.descripcion.trim() &&
      (config.whatsapp.trim() || config.horarios.trim()),
  );
}
