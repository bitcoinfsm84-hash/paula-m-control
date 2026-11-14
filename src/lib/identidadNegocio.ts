/**
 * Identidad visual del negocio (Fase 5).
 *
 * Módulo puro (sin React, Supabase ni Dexie) para poder testearlo en Node.
 * Regla de oro: la cabecera de la app y de los comprobantes es del NEGOCIO;
 * nunca se toma la foto/nombre del perfil de la empleada o revendedora.
 */

export interface NegocioIdentidad {
  nombre: string | null;
  telefono: string | null;
  logoUrl: string | null;
}

/** Datos mínimos de acceso que necesita la identidad. */
export interface FuenteIdentidad {
  nombreNegocio?: string | null;
  telefono?: string | null;
  logoUrl?: string | null;
}

/** Normaliza los datos del acceso; null / vacíos quedan como null. */
export function identidadDeAcceso(
  acceso: FuenteIdentidad | null | undefined,
): NegocioIdentidad {
  return {
    nombre: acceso?.nombreNegocio?.trim() || null,
    telefono: acceso?.telefono?.trim() || null,
    logoUrl: acceso?.logoUrl?.trim() || null,
  };
}

/** Campos de identidad que puede tener un comprobante. */
export interface CabeceraComprobante {
  nombreNegocio?: string;
  negocioTelefono?: string | null;
  negocioFoto?: string | null;
}

/**
 * Aplica la identidad del negocio sobre los datos del comprobante.
 *
 * - El nombre y el teléfono del negocio pisan lo que venga de la pantalla.
 * - Sin logo propio NO se usa la foto personal: queda null (monograma).
 */
export function aplicarIdentidadComprobante<T extends CabeceraComprobante>(
  datos: T,
  identidad: NegocioIdentidad | null,
): T {
  if (!identidad) return datos;
  return {
    ...datos,
    nombreNegocio: identidad.nombre ?? datos.nombreNegocio,
    negocioTelefono: identidad.telefono ?? datos.negocioTelefono ?? null,
    negocioFoto: identidad.logoUrl,
  };
}

/** Iniciales del negocio para el monograma cuando no hay logo. */
export function inicialesNegocio(texto: string | null | undefined): string {
  const palabras = (texto ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);
  if (palabras.length === 0) return "PM";
  return palabras.map((palabra) => palabra.charAt(0).toUpperCase()).join("");
}

/** ¿Es una URL de imagen segura para <img>/background? */
export function urlLogoUtilizable(valor: string | null | undefined): string | null {
  const limpio = (valor ?? "").trim();
  if (!limpio) return null;
  if (/^(data:image\/|https?:\/\/|\/)/i.test(limpio)) return limpio;
  return null;
}
