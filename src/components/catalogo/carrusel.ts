// Imports relativos: se testea con node --test (sin alias `@/`).
import type { ProductoCatalogo } from "../../lib/catalogo.ts";

/**
 * Selección de la fila superior de la vidriera (P5c).
 *
 * Sólo productos **etiquetados** (más vendido, oferta, nuevo o temporada) y con
 * stock: si no hay ninguno, el carrusel no se muestra y la grilla queda como
 * única superficie (así no se duplican los mismos productos).
 */

export const MAX_DESTACADOS = 8;

/** Avance circular para las flechas y la rotación automática. */
export function siguienteDestacado(actual: number, total: number): number {
  if (total <= 0) return 0;
  return (Math.max(0, Math.trunc(actual)) + 1) % total;
}

export function anteriorDestacado(actual: number, total: number): number {
  if (total <= 0) return 0;
  return (Math.max(0, Math.trunc(actual)) - 1 + total) % total;
}

const ETIQUETAS: ReadonlyArray<{ clave: RegExp; peso: number }> = [
  { clave: /vendido/, peso: 0 },
  { clave: /oferta/, peso: 1 },
  { clave: /nuevo/, peso: 2 },
  { clave: /temporada/, peso: 3 },
];

function normalizarEtiqueta(valor: string): string {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

const ETIQUETAS_BASE = new Set([
  "nuevo",
  "oferta",
  "temporada",
  "mas_vendido",
]);

const ETIQUETAS_NO_COMERCIALES = new Set([
  "regalo",
  "navidad",
  "reyes",
  "ocasion",
]);

function esEtiquetaComercial(normalizada: string): boolean {
  return (
    normalizada.length >= 2 &&
    !normalizada.startsWith("ocasion:") &&
    !ETIQUETAS_NO_COMERCIALES.has(normalizada)
  );
}

function etiquetaPersonalizada(
  producto: Pick<ProductoCatalogo, "etiquetas">,
): string | null {
  for (const etiqueta of producto.etiquetas ?? []) {
    const normalizada = normalizarEtiqueta(etiqueta);
    if (
      normalizada &&
      esEtiquetaComercial(normalizada) &&
      !ETIQUETAS_BASE.has(normalizada) &&
      !normalizada.includes("vendido")
    ) {
      return String(etiqueta).trim();
    }
  }
  return null;
}

/** Etiqueta breve del estado comercial de un producto destacado. */
export function etiquetaDestacado(
  producto: Pick<ProductoCatalogo, "etiquetas" | "precio_oferta" | "precio_venta">,
): string {
  const etiquetas = (producto.etiquetas ?? []).map((etiqueta) =>
    normalizarEtiqueta(etiqueta),
  );
  const oferta = Number(producto.precio_oferta ?? 0);
  if (
    (oferta > 0 && oferta < Number(producto.precio_venta)) ||
    etiquetas.some((etiqueta) => etiqueta.includes("oferta"))
  ) {
    return "Oferta";
  }
  if (etiquetas.some((etiqueta) => etiqueta.includes("temporada"))) {
    return "Nueva temporada";
  }
  if (etiquetas.some((etiqueta) => etiqueta.includes("vendido"))) {
    return "Más vendido";
  }
  if (etiquetas.some((etiqueta) => etiqueta.includes("nuevo"))) {
    return "Nuevo";
  }
  return etiquetaPersonalizada(producto) ?? "Destacado";
}

/** Peso de un producto según su mejor etiqueta (9 = no es destacado). */
export function pesoDestacado(
  producto: Pick<ProductoCatalogo, "etiquetas">,
): number {
  let mejor = 9;
  for (const etiqueta of producto.etiquetas ?? []) {
    const texto = normalizarEtiqueta(etiqueta);
    for (const regla of ETIQUETAS) {
      if (regla.clave.test(texto) && regla.peso < mejor) mejor = regla.peso;
    }
  }
  if (mejor === 9 && etiquetaPersonalizada(producto)) mejor = 4;
  return mejor;
}

/** ¿Tiene una etiqueta comercial, base o personalizada? */
export function tieneEtiquetaComercial(
  producto: Pick<ProductoCatalogo, "etiquetas">,
): boolean {
  return (producto.etiquetas ?? []).some((etiqueta) => {
    return esEtiquetaComercial(normalizarEtiqueta(etiqueta));
  });
}

/** ¿El producto va a la fila de destacados? */
export function esDestacado(
  producto: Pick<ProductoCatalogo, "etiquetas" | "stock_actual">,
): boolean {
  return (
    Number(producto.stock_actual) > 0 && tieneEtiquetaComercial(producto)
  );
}

/**
 * Ritmo transparente: alterna accesibles y de mayor valor para que la rotación
 * no muestre siempre el mismo extremo de precio.
 */
export function equilibrarPorPrecio(
  productos: readonly ProductoCatalogo[],
): ProductoCatalogo[] {
  const precio = (producto: ProductoCatalogo) => {
    const oferta = Number(producto.precio_oferta ?? 0);
    const venta = Number(producto.precio_venta ?? 0);
    return Number.isFinite(oferta) && oferta > 0 && oferta < venta
      ? oferta
      : Number.isFinite(venta)
        ? venta
        : 0;
  };
  const ordenados = [...productos].sort(
    (a, b) => precio(a) - precio(b) || String(a.nombre).localeCompare(String(b.nombre), "es"),
  );
  const mitad = Math.ceil(ordenados.length / 2);
  const accesibles = ordenados.slice(0, mitad);
  const mayores = ordenados.slice(mitad);
  const resultado: ProductoCatalogo[] = [];
  for (let indice = 0; indice < mitad; indice += 1) {
    if (accesibles[indice]) resultado.push(accesibles[indice]);
    if (mayores[indice]) resultado.push(mayores[indice]);
  }
  return resultado;
}

/**
 * Destacados ordenados por prioridad de etiqueta y equilibrados por precio.
 * El filtro es estricto: sólo etiquetas comerciales.
 */
export function destacadosDe(
  productos: readonly ProductoCatalogo[],
  limite: number = MAX_DESTACADOS,
): ProductoCatalogo[] {
  const tope = Number.isFinite(limite) && limite > 0 ? Math.trunc(limite) : MAX_DESTACADOS;

  return equilibrarPorPrecio(
    productos
      .filter(esDestacado)
      .sort(
        (a, b) =>
          pesoDestacado(a) - pesoDestacado(b) ||
          String(a.nombre).localeCompare(String(b.nombre), "es"),
      )
      .slice(0, tope),
  );
}
