/**
 * Parser puro del ranking de favoritos (Fase 60).
 *
 * Vive separado de `favoritosNube` para poder testearse con `node --test` sin
 * alias ni Supabase.
 */

export interface FilaRankingFavoritos {
  productoId: string;
  nombre: string;
  categoria: string | null;
  imagenUrl: string | null;
  precioVenta: number;
  stock: number;
  activo: boolean;
  oculto: boolean;
  favoritos: number;
}

function comoObjeto(valor: unknown): Record<string, unknown> | null {
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : null;
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function numero(valor: unknown): number {
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : 0;
}

/** Interpreta la respuesta de `favoritos_ranking`. */
export function parseRankingFavoritos(respuesta: unknown): FilaRankingFavoritos[] {
  const fila = comoObjeto(Array.isArray(respuesta) ? respuesta[0] : respuesta);
  if (!fila || fila.ok !== true) return [];
  const crudos = Array.isArray(fila.productos) ? fila.productos : [];

  const items: FilaRankingFavoritos[] = [];
  for (const crudo of crudos) {
    const objeto = comoObjeto(crudo);
    const productoId = objeto ? texto(objeto.producto_id) : null;
    const nombre = objeto ? texto(objeto.nombre) : null;
    if (!objeto || !productoId || !nombre) continue;
    items.push({
      productoId,
      nombre,
      categoria: texto(objeto.categoria),
      imagenUrl: texto(objeto.imagen_url),
      precioVenta: numero(objeto.precio_venta),
      stock: Math.trunc(numero(objeto.stock_actual)),
      activo: objeto.activo !== false,
      oculto: Boolean(objeto.oculto),
      favoritos: Math.max(0, Math.trunc(numero(objeto.favoritos))),
    });
  }
  return items;
}
