import {
  preciosProducto,
  type ProductoCatalogo,
} from "./catalogo.ts";

/**
 * Descubrimiento de la ficha: relacionados, regalos y afinidad de categorías.
 *
 * Todo se calcula sobre el catálogo visible/real. Nunca inventa stock ni repite
 * el producto que el visitante está mirando.
 */

function normalizar(valor: string | null | undefined): string {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function palabras(valor: string | null | undefined): string[] {
  return normalizar(valor).split(" ").filter((palabra) => palabra.length >= 3);
}

function stock(producto: ProductoCatalogo): number {
  return Math.max(0, Math.trunc(Number(producto.stock_actual ?? 0)));
}

function etiquetas(producto: ProductoCatalogo): string[] {
  return (producto.etiquetas ?? []).map((etiqueta) => normalizar(etiqueta));
}

function afinidadCategoria(actual: ProductoCatalogo, otro: ProductoCatalogo): number {
  const a = normalizar(actual.categoria);
  const b = normalizar(otro.categoria);
  if (!a || !b) return 0;
  if (a === b) return 100;

  const palabrasA = new Set(palabras(a));
  const palabrasB = new Set(palabras(b));
  let puntaje = 0;
  for (const palabra of palabrasB) {
    if (palabrasA.has(palabra)) puntaje += 18;
  }
  return puntaje;
}

function afinidadEtiquetas(actual: ProductoCatalogo, otro: ProductoCatalogo): number {
  const a = new Set(etiquetas(actual));
  const b = new Set(etiquetas(otro));
  let puntaje = 0;
  for (const etiqueta of b) {
    if (a.has(etiqueta)) puntaje += 8;
  }
  return puntaje;
}

function afinidadNombre(actual: ProductoCatalogo, otro: ProductoCatalogo): number {
  const a = new Set(palabras(`${actual.nombre} ${actual.categoria}`));
  const b = palabras(`${otro.nombre} ${otro.categoria}`);
  let puntaje = 0;
  for (const palabra of b) {
    if (a.has(palabra)) puntaje += 3;
  }
  return puntaje;
}

function ordenarPorPrecio(a: ProductoCatalogo, b: ProductoCatalogo): number {
  return (
    preciosProducto(a).contadoVigente - preciosProducto(b).contadoVigente ||
    String(a.nombre).localeCompare(String(b.nombre), "es")
  );
}

/**
 * Relacionados ampliados: misma categoría primero, luego subcategorías,
 * etiquetas compartidas y afinidad de nombre. Todos con stock y sin el actual.
 */
export function relacionadosAmpliadosDe(
  productos: readonly ProductoCatalogo[],
  actual: ProductoCatalogo,
  limite = 8,
): ProductoCatalogo[] {
  const tope = Number.isFinite(limite) && limite > 0 ? Math.trunc(limite) : 8;

  return productos
    .filter(
      (producto) =>
        producto.id !== actual.id && stock(producto) > 0,
    )
    .map((producto) => ({
      producto,
      puntaje:
        afinidadCategoria(actual, producto) +
        afinidadEtiquetas(actual, producto) +
        afinidadNombre(actual, producto),
    }))
    .filter((fila) => fila.puntaje > 0)
    .sort(
      (a, b) =>
        b.puntaje - a.puntaje || ordenarPorPrecio(a.producto, b.producto),
    )
    .slice(0, tope)
    .map((fila) => fila.producto);
}

const CATEGORIAS_REGALO = [
  "perfumes",
  "accesorios",
  "ropa",
  "calzado",
  "bazar hogar",
  "hogar",
  "juguetes",
  "tecnologia",
  "audio",
  "blanqueria",
  "carteras",
  "panuelos",
  "aros",
  "relojes",
];

function esCategoriaRegalo(producto: ProductoCatalogo): boolean {
  const categoria = normalizar(producto.categoria);
  return CATEGORIAS_REGALO.some(
    (clave) => categoria === clave || categoria.includes(clave),
  );
}

function puntajeRegalo(producto: ProductoCatalogo): number {
  let puntaje = 0;
  if (esCategoriaRegalo(producto)) puntaje += 10;
  const tags = etiquetas(producto);
  if (tags.some((tag) => tag.includes("regalo"))) puntaje += 8;
  if (tags.some((tag) => tag.includes("oferta"))) puntaje += 3;
  if (tags.some((tag) => tag.includes("nuevo") || tag.includes("temporada"))) {
    puntaje += 2;
  }
  return puntaje;
}

/**
 * Ideas para regalar: variedad de rubros, con stock, sin el actual y sin los
 * productos que ya se mostraron en relacionados.
 */
export function ideasParaRegalar(
  productos: readonly ProductoCatalogo[],
  actual: ProductoCatalogo,
  excluir: readonly string[] = [],
  limite = 4,
): ProductoCatalogo[] {
  const tope = Number.isFinite(limite) && limite > 0 ? Math.trunc(limite) : 4;
  const vistos = new Set<string>([actual.id, ...excluir]);
  const porCategoria = new Map<string, number>();
  const elegidos: ProductoCatalogo[] = [];

  const candidatos = productos
    .filter(
      (producto) =>
        !vistos.has(producto.id) &&
        stock(producto) > 0 &&
        puntajeRegalo(producto) > 0,
    )
    .sort((a, b) => puntajeRegalo(b) - puntajeRegalo(a) || ordenarPorPrecio(a, b));

  for (const producto of candidatos) {
    const categoria = normalizar(producto.categoria) || "otros";
    const cantidad = porCategoria.get(categoria) ?? 0;
    if (cantidad >= 2) continue;
    porCategoria.set(categoria, cantidad + 1);
    elegidos.push(producto);
    if (elegidos.length >= tope) break;
  }

  return elegidos;
}
