/**
 * Reglas del perfil del miembro (Fase 57 / P5b).
 *
 * Un perfil está completo con **nombre y apellido** (2+ palabras) y un
 * teléfono personal válido (8..15 dígitos). Esta regla la usan el formulario,
 * el candado de compartir y el indicador de /admin.
 */

export type FaltaPerfil = "nombre" | "telefono" | "ambos" | null;

export interface DatosPerfil {
  nombre?: string | null;
  telefono?: string | null;
}

function limpiar(valor: unknown): string {
  return String(valor ?? "")
    .replace(/[\u0000-\u001f\u007f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Partes del nombre (una por palabra). */
export function palabrasNombre(nombre: string | null | undefined): string[] {
  const limpio = limpiar(nombre);
  return limpio ? limpio.split(" ") : [];
}

/** Cantidad de dígitos del teléfono (ignora espacios, guiones y +). */
export function digitosTelefono(telefono: string | null | undefined): number {
  return String(telefono ?? "").replace(/\D/g, "").length;
}

/** ¿Nombre con 2+ palabras? */
export function nombreCompleto(nombre: string | null | undefined): boolean {
  return palabrasNombre(nombre).length >= 2;
}

/** ¿Teléfono con 8..15 dígitos? */
export function telefonoValido(telefono: string | null | undefined): boolean {
  const digitos = digitosTelefono(telefono);
  return digitos >= 8 && digitos <= 15;
}

/** ¿El perfil está completo? */
export function perfilCompleto(datos: DatosPerfil): boolean {
  return nombreCompleto(datos.nombre) && telefonoValido(datos.telefono);
}

/** Qué falta (para el mensaje del candado). */
export function faltaPerfil(datos: DatosPerfil): FaltaPerfil {
  const sinNombre = !nombreCompleto(datos.nombre);
  const sinTelefono = !telefonoValido(datos.telefono);

  if (sinNombre && sinTelefono) return "ambos";
  if (sinNombre) return "nombre";
  if (sinTelefono) return "telefono";
  return null;
}

/** Texto corto para explicar qué falta. */
export function textoFaltaPerfil(falta: FaltaPerfil): string {
  switch (falta) {
    case "nombre":
      return "Completá tu nombre y apellido.";
    case "telefono":
      return "Agregá tu teléfono personal.";
    case "ambos":
      return "Completá tu nombre y apellido y tu teléfono personal.";
    default:
      return "Tu perfil está completo.";
  }
}
