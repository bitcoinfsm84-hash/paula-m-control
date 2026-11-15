/**
 * Categorías sugeridas para el formulario de producto.
 *
 * Módulo puro: la base fija se la pasa el llamador (`CATEGORIAS_PRODUCTO`) y
 * acá se suman las categorías que ya usan los productos. Sin duplicados y en
 * orden alfabético, listo para el `<datalist>` (la persona igual puede escribir
 * una nueva).
 */

export function construirCategorias(
  base: readonly string[],
  usadas: readonly (string | null | undefined)[],
): string[] {
  const categorias = new Set<string>();

  for (const valor of [...base, ...usadas]) {
    const limpio = (valor ?? "").trim();
    if (limpio) categorias.add(limpio);
  }

  return [...categorias].sort((a, b) => a.localeCompare(b, "es"));
}
