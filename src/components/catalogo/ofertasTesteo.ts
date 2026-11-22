/**
 * Selección del bloque "Ofertas / Para probar".
 *
 * Prioriza ofertas reales; si no hay, propone novedades o stock bajo. Nunca
 * repite el producto que ya está visible en el banner de destacados.
 */

export interface ProductoOfertaTesteo {
  id: string;
  precio_venta: number;
  precio_oferta?: number | null;
  stock_actual: number;
  etiquetas?: string[];
}

export interface SeleccionOfertasTesteo<T> {
  titulo: "Ofertas" | "Para probar";
  items: T[];
}

function esOferta(producto: ProductoOfertaTesteo): boolean {
  const oferta = Number(producto.precio_oferta ?? 0);
  return oferta > 0 && oferta < Number(producto.precio_venta);
}

function esParaProbar(producto: ProductoOfertaTesteo): boolean {
  const etiquetas = (producto.etiquetas ?? []).map((etiqueta) =>
    etiqueta.toLowerCase(),
  );
  return (
    etiquetas.some(
      (etiqueta) =>
        etiqueta.includes("nuevo") || etiqueta.includes("temporada"),
    ) || Number(producto.stock_actual) <= 3
  );
}

export function seleccionarOfertasTesteo<T extends ProductoOfertaTesteo>(
  productos: readonly T[],
  excluirId?: string | null,
  limite = 2,
): SeleccionOfertasTesteo<T> | null {
  const tope = Number.isFinite(limite) && limite > 0 ? Math.trunc(limite) : 2;
  const candidatos = productos.filter((producto) => producto.id !== excluirId);
  const ofertas = candidatos.filter(esOferta).slice(0, tope);

  if (ofertas.length > 0) {
    return { titulo: "Ofertas", items: ofertas };
  }

  const testeo = candidatos.filter(esParaProbar).slice(0, tope);
  return testeo.length > 0 ? { titulo: "Para probar", items: testeo } : null;
}
