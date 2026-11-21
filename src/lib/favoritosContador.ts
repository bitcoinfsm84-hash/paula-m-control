/**
 * Contador de guardados para la vidriera (Bloque 4).
 *
 * Suma el total de la nube y el incremento optimista del navegador cuando el
 * visitante marca el corazón. No guarda identidad: sólo se muestra el número.
 */

export function contarFavoritos(
  base: unknown,
  incrementoLocal: unknown = 0,
): number | null {
  const baseNumero = Number(base);
  const baseValida =
    Number.isFinite(baseNumero) && baseNumero > 0 ? Math.trunc(baseNumero) : 0;
  const incremento = Number(incrementoLocal);
  const extra =
    Number.isFinite(incremento) && incremento > 0 ? Math.trunc(incremento) : 0;
  const total = baseValida + extra;
  return total > 0 ? total : null;
}
