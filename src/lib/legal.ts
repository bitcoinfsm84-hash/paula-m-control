/**
 * Datos y versión de los documentos legales.
 *
 * EDITAR ANTES DE PUBLICAR: completá el domicilio legal, el CUIT (si
 * corresponde) y el correo de contacto reales. La versión se guarda junto a la
 * aceptación del usuario en Supabase.
 */

export const TERMINOS_VERSION = "2026-11-14";

export const TITULAR = {
  nombre: "Paula M control",
  producto: "Paula M control — Libreta de cobros",
  email: "soporte@paulamcontrol.app",
  domicilio: "Domicilio legal a completar por el titular",
  cuit: "CUIT a completar por el titular",
  pais: "Argentina",
  jurisdiccion: "Ciudad Autónoma de Buenos Aires, Argentina",
} as const;

export const LEGAL_ACTUALIZADO = "14 de noviembre de 2026";
