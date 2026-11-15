/**
 * Helpers puros de productos (Fase 10): SKU/código.
 *
 * El código es único por negocio y case-insensitive en la base; acá se
 * normaliza para mostrarlo y para dar un error claro antes de sincronizar.
 */

/** Normaliza el SKU: sin espacios en los extremos y en mayúsculas. */
export function normalizarCodigo(valor: string | null | undefined): string | null {
  const codigo = (valor ?? "").trim();
  if (!codigo) return null;
  return codigo.toUpperCase();
}

/** ¿Otro producto del mismo negocio ya usa este código? (case-insensitive) */
export function codigoEnUso(
  productos: ReadonlyArray<{ id: string; codigo?: string | null }>,
  codigo: string | null | undefined,
  excluirId?: string | null,
): boolean {
  const buscado = normalizarCodigo(codigo)?.toLowerCase();
  if (!buscado) return false;
  return productos.some(
    (producto) =>
      producto.id !== excluirId &&
      (producto.codigo ?? "").trim().toLowerCase() === buscado,
  );
}
