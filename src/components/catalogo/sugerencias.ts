// Imports relativos: se testea con node --test (sin alias `@/`).
import type { ProductoCatalogo } from "../../lib/catalogo.ts";

/**
 * Micro-sugerencias del catálogo (P5c-bis).
 *
 * Motor puro: elige **una** sugerencia con datos reales del catálogo (nunca
 * inventa productos, precios ni escasez). Prioridad:
 *
 *   1. producto abierto → relacionado de la misma categoría;
 *   2. etiqueta `temporada` con stock ≤ 3 → "último de esta temporada";
 *   3. intereses guardados → categoría que le gusta;
 *   4. estacional por mes (verano/invierno).
 */

export type TipoSugerencia = "relacionado" | "temporada" | "interes" | "estacional";

export interface Sugerencia {
  /** Id estable (para el freno de frecuencia). */
  id: string;
  tipo: TipoSugerencia;
  texto: string;
  /** Producto destino (ficha) si aplica. */
  productoId?: string;
  productoSlug?: string | null;
  /** Categoría destino (filtro) si aplica. */
  categoria?: string;
  /** Estación usada por la regla estacional. */
  estacion?: "verano" | "invierno";
}

export interface InteresesSugerencia {
  categorias: string[];
}

/** Freno de frecuencia (30 minutos). */
export const COOLDOWN_SUGERENCIA_MS = 30 * 60 * 1000;

function stockDe(producto: ProductoCatalogo): number {
  const stock = Number(producto.stock_actual);
  return Number.isFinite(stock) ? Math.max(0, Math.trunc(stock)) : 0;
}

function nombreCorto(valor: string | null | undefined, maximo = 60): string {
  return String(valor ?? "")
    .replace(/[\u0000-\u001f\u007f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maximo);
}

function categoriaCorta(valor: string | null | undefined): string {
  return nombreCorto(valor, 40);
}

function tieneEtiqueta(
  producto: ProductoCatalogo,
  clave: string,
): boolean {
  return (producto.etiquetas ?? []).some((etiqueta) =>
    String(etiqueta ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .includes(clave),
  );
}

function estacionDe(ahora: Date): "verano" | "invierno" | null {
  const mes = ahora.getMonth(); // 0 = enero
  if (mes === 11 || mes <= 2) return "verano";
  if (mes >= 5 && mes <= 7) return "invierno";
  return null;
}

/**
 * Devuelve **una** sugerencia (o `null`). El orden de las reglas es fijo y
 * cada una solo usa datos del catálogo recibido.
 */
export function sugerenciasDe(opciones: {
  productos: readonly ProductoCatalogo[];
  productoActual?: ProductoCatalogo | null;
  intereses?: InteresesSugerencia | null;
  ahora?: Date;
}): Sugerencia | null {
  const { productos, productoActual, intereses } = opciones;
  const ahora = opciones.ahora ?? new Date();
  const disponibles = productos.filter((producto) => stockDe(producto) > 0);

  // 1. Relacionado de la misma categoría que el producto abierto.
  if (productoActual) {
    const categoria = categoriaCorta(productoActual.categoria).toLowerCase();
    const relacionado = disponibles
      .filter(
        (producto) =>
          producto.id !== productoActual.id &&
          categoria &&
          categoriaCorta(producto.categoria).toLowerCase() === categoria,
      )
      .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"))[0];

    if (relacionado) {
      const nombre = nombreCorto(relacionado.nombre);
      return {
        id: `rel:${relacionado.id}`,
        tipo: "relacionado",
        texto: `¿Ya viste ${nombre}?`,
        productoId: relacionado.id,
        productoSlug: relacionado.slug ?? null,
      };
    }
  }

  // 2. Último producto de temporada (stock ≤ 3).
  const temporada = disponibles
    .filter(
      (producto) =>
        tieneEtiqueta(producto, "temporada") && stockDe(producto) <= 3,
    )
    .sort(
      (a, b) =>
        stockDe(a) - stockDe(b) ||
        String(a.nombre).localeCompare(String(b.nombre), "es"),
    )[0];

  if (temporada) {
    const categoria = categoriaCorta(temporada.categoria);
    return {
      id: `temp:${temporada.id}`,
      tipo: "temporada",
      texto: categoria
        ? `Último ${categoria} de esta temporada`
        : `Quedan pocas unidades de ${nombreCorto(temporada.nombre)}`,
      productoId: temporada.id,
      productoSlug: temporada.slug ?? null,
      categoria: categoria || undefined,
    };
  }

  // 3. Intereses guardados: categoría con stock.
  const categoriasInteres = (intereses?.categorias ?? [])
    .map((categoria) => categoriaCorta(categoria))
    .filter(Boolean);

  if (categoriasInteres.length > 0) {
    const conInteres = disponibles.find((producto) =>
      categoriasInteres.some(
        (categoria) =>
          categoria.toLowerCase() ===
          categoriaCorta(producto.categoria).toLowerCase(),
      ),
    );

    if (conInteres) {
      const categoria = categoriaCorta(conInteres.categoria);
      return {
        id: `int:${categoria.toLowerCase()}`,
        tipo: "interes",
        texto: `¿Seguís buscando ${categoria}?`,
        productoId: conInteres.id,
        productoSlug: conInteres.slug ?? null,
        categoria,
      };
    }
  }

  // 4. Estacional por mes, sólo si hay algo para mostrar.
  const estacion = estacionDe(ahora);
  if (estacion && disponibles.length > 0) {
    return {
      id: `est:${estacion}`,
      tipo: "estacional",
      texto:
        estacion === "verano"
          ? "¿Ya estás preparado para este verano?"
          : "¿Ya tenés lo que necesitás para este invierno?",
      estacion,
    };
  }

  return null;
}

/**
 * Freno de frecuencia puro: 1 vez por sesión por id y cooldown de 30 minutos.
 *
 * `ultimaVez` es el timestamp (ms) de la última vez que se mostró ese id.
 */
export function puedeMostrarSugerencia(
  id: string,
  ultimaVez: number | null,
  vistasSesion: readonly string[],
  ahora: number = Date.now(),
): boolean {
  if (!id) return false;
  if (vistasSesion.includes(id)) return false;
  if (ultimaVez !== null && Number.isFinite(ultimaVez)) {
    if (ahora - ultimaVez < COOLDOWN_SUGERENCIA_MS) return false;
  }
  return true;
}
