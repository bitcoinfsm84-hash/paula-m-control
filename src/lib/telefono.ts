/**
 * Utilidades de teléfono para el registro por número.
 *
 * Las cuentas usan el teléfono como identificador visible. Por debajo,
 * Supabase Auth trabaja con email + contraseña (no requiere SMS): el teléfono
 * normalizado se convierte en un email interno determinístico. Así dos personas
 * con el mismo número no pueden crear dos cuentas.
 */

/** Solo dígitos. */
export function soloDigitos(valor: string): string {
  return (valor ?? "").replace(/\D/g, "");
}

/**
 * Normaliza un teléfono argentino a su forma canónica de 10 dígitos
 * (código de área + abonado), aceptando +54 9, 0 inicial y el 15 intermedio.
 */
export function normalizarTelefono(valor: string): string {
  let digitos = soloDigitos(valor);
  if (!digitos) return "";

  // Sacar prefijo internacional 54 y el 9 de celular.
  if (digitos.startsWith("54")) digitos = digitos.slice(2);
  if (digitos.startsWith("9")) digitos = digitos.slice(1);
  // Sacar 0 de larga distancia.
  digitos = digitos.replace(/^0+/, "");

  // "11 15 5555 4444" -> "11 5555 4444"
  if (digitos.length === 11 && digitos.slice(2, 4) === "15") {
    digitos = `${digitos.slice(0, 2)}${digitos.slice(4)}`;
  }

  return digitos;
}

/** Acepta fijos y celulares de 8 a 15 dígitos. */
export function telefonoValido(valor: string): boolean {
  const digitos = normalizarTelefono(valor);
  return digitos.length >= 8 && digitos.length <= 15;
}

/** Email interno determinístico para Supabase Auth. */
export function telefonoAEmail(valor: string): string {
  return `tel-${normalizarTelefono(valor)}@telefonos.paulamcontrol.app`;
}

/** Etiqueta legible: "11 5555-4444". */
export function telefonoLegible(valor: string): string {
  const digitos = normalizarTelefono(valor);
  if (digitos.length === 10) {
    return `${digitos.slice(0, 2)} ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
  }
  return digitos;
}
