/**
 * Piezas puras del radar de demanda (Fase 61).
 *
 * No guardan nada del visitante: sólo el término buscado (saneado), cuántas
 * veces y cuándo. Las usan la vidriera y el panel de la dueña.
 */

export interface BusquedaRadar {
  texto: string;
  veces: number;
  ultimaVez: string | null;
}

export interface ProductoStockQuieto {
  productoId: string;
  nombre: string;
  categoria: string | null;
  imagenUrl: string | null;
  precioVenta: number;
  stock: number;
  creadoEn: string | null;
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

/** Saneo del término: sin control/HTML, espacios colapsados, 2..80 chars. */
export function normalizarTextoBusqueda(valor: unknown): string {
  const limpio = String(valor ?? "")
    .replace(/[<>]/g, " ")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return limpio.length >= 2 ? limpio : "";
}

/** Interpreta `radar_busquedas`. */
export function parseBusquedasRadar(respuesta: unknown): BusquedaRadar[] {
  const fila = comoObjeto(Array.isArray(respuesta) ? respuesta[0] : respuesta);
  if (!fila || fila.ok !== true) return [];
  const crudos = Array.isArray(fila.busquedas) ? fila.busquedas : [];

  const items: BusquedaRadar[] = [];
  for (const crudo of crudos) {
    const objeto = comoObjeto(crudo);
    const textoTermino = objeto ? texto(objeto.texto) : null;
    if (!objeto || !textoTermino) continue;
    items.push({
      texto: textoTermino,
      veces: Math.max(0, Math.trunc(numero(objeto.veces))),
      ultimaVez: texto(objeto.ultima_vez),
    });
  }
  return items;
}

/** Interpreta `radar_stock_quieto`. */
export function parseStockQuieto(respuesta: unknown): ProductoStockQuieto[] {
  const fila = comoObjeto(Array.isArray(respuesta) ? respuesta[0] : respuesta);
  if (!fila || fila.ok !== true) return [];
  const crudos = Array.isArray(fila.productos) ? fila.productos : [];

  const items: ProductoStockQuieto[] = [];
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
      stock: Math.max(0, Math.trunc(numero(objeto.stock_actual))),
      creadoEn: texto(objeto.creado_en),
    });
  }
  return items;
}
