import {
  type ProductoCatalogo,
} from "./catalogo.ts";
import type { OcasionEstacional } from "./calendarioEstacional.ts";

/**
 * Temporadas comerciales del hemisferio sur + cascada del catálogo.
 *
 * La prioridad nunca oculta productos: separa arriba los que mejor encajan y
 * conserva el resto con un orden variado por categorías.
 */

export type TemporadaId = "verano" | "otono" | "invierno" | "primavera";

export interface TemporadaCatalogo {
  id: TemporadaId;
  etiqueta: string;
  categorias: string[];
  palabrasClave: string[];
}

const TEMPORADAS: Record<TemporadaId, TemporadaCatalogo> = {
  verano: {
    id: "verano",
    etiqueta: "Verano",
    categorias: ["Ropa", "Calzado", "Accesorios", "Bazar & Hogar"],
    palabrasClave: [
      "remera",
      "musculosa",
      "short",
      "bermuda",
      "ojota",
      "sandalia",
      "malla",
      "bikini",
      "traje de baño",
      "reposera",
      "sombrilla",
      "fresco",
      "verano",
    ],
  },
  otono: {
    id: "otono",
    etiqueta: "Otoño",
    categorias: ["Ropa", "Calzado", "Accesorios"],
    palabrasClave: [
      "campera",
      "trench",
      "sweater",
      "buzo",
      "botas",
      "media estación",
      "otoño",
    ],
  },
  invierno: {
    id: "invierno",
    etiqueta: "Invierno",
    categorias: ["Ropa", "Calzado", "Accesorios", "Blanquería"],
    palabrasClave: [
      "abrigo",
      "campera",
      "buzo",
      "sweater",
      "bufanda",
      "guantes",
      "botas",
      "invierno",
      "polar",
    ],
  },
  primavera: {
    id: "primavera",
    etiqueta: "Primavera",
    categorias: ["Ropa", "Calzado", "Accesorios"],
    palabrasClave: [
      "vestido",
      "blusa",
      "remera",
      "sandalia",
      "floreado",
      "primavera",
      "liviano",
    ],
  },
};

/** Temporada por fecha calendario (mes 12/1/2 = verano, etc.). */
export function temporadaDeFecha(hoyISO: string): TemporadaCatalogo {
  const mes = Number(hoyISO.slice(5, 7));
  if (mes === 12 || mes === 1 || mes === 2) return TEMPORADAS.verano;
  if (mes >= 3 && mes <= 5) return TEMPORADAS.otono;
  if (mes >= 6 && mes <= 8) return TEMPORADAS.invierno;
  return TEMPORADAS.primavera;
}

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

function puntaje(
  producto: ProductoCatalogo,
  categorias: readonly string[],
  palabrasClave: readonly string[],
): number {
  const categoria = normalizar(producto.categoria);
  const nombre = normalizar(producto.nombre);
  const descripcion = normalizar(producto.descripcion);
  const etiquetas = (producto.etiquetas ?? []).map(normalizar);
  const categoriasNorm = categorias.map(normalizar);
  const palabrasNorm = palabrasClave.map(normalizar);

  let total = 0;
  if (categoriasNorm.some((clave) => categoria === clave)) total += 40;
  else if (categoriasNorm.some((clave) => categoria.includes(clave))) total += 24;
  if (palabrasNorm.some((palabra) => nombre.includes(palabra))) total += 20;
  if (palabrasNorm.some((palabra) => descripcion.includes(palabra))) total += 8;
  if (palabrasNorm.some((palabra) => categoria.includes(palabra))) total += 10;
  if (etiquetas.some((tag) => palabrasNorm.some((palabra) => tag.includes(palabra)))) {
    total += 6;
  }
  return total;
}

export interface AvisoCatalogo {
  tipo: "festiva" | "temporada";
  etiqueta: string;
  detalle: string;
}

/**
 * Aviso compacto del catálogo. Se oculta si el visitante ya aplicó una
 * búsqueda, categoría o filtro explícito: en ese caso manda su criterio.
 */
export function avisoCatalogo(datos: {
  sinFiltroExplicito: boolean;
  ocasion?: OcasionEstacional | null;
  temporada?: TemporadaCatalogo | null;
}): AvisoCatalogo | null {
  if (!datos.sinFiltroExplicito) return null;

  if (datos.ocasion) {
    const dias = datos.ocasion.diasRestantes;
    return {
      tipo: "festiva",
      etiqueta: datos.ocasion.etiqueta,
      detalle:
        dias === 0
          ? "Es hoy. Priorizamos opciones reales para esta fecha."
          : `Faltan ${dias} día${dias === 1 ? "" : "s"}. Priorizamos opciones reales para esta fecha.`,
    };
  }

  if (datos.temporada) {
    return {
      tipo: "temporada",
      etiqueta: `Temporada ${datos.temporada.etiqueta}`,
      detalle: "Priorizamos opciones reales para estos días.",
    };
  }

  return null;
}

/**
 * Orden base "vivo": intercala categorías en vez de dejar todos los productos
 * de un rubro juntos. La rotación cambia por día para no parecer una lista
 * congelada, pero es determinista para una fecha.
 */
export function ordenBaseVivo(
  productos: readonly ProductoCatalogo[],
  hoyISO = "",
): ProductoCatalogo[] {
  const grupos = new Map<string, ProductoCatalogo[]>();
  for (const producto of productos) {
    const clave = normalizar(producto.categoria) || "otros";
    const lista = grupos.get(clave) ?? [];
    lista.push(producto);
    grupos.set(clave, lista);
  }

  const listas = [...grupos.values()];
  if (listas.length <= 1) return [...productos];

  const dia = Number(hoyISO.slice(8, 10)) || 0;
  const orden = listas.map((_, indice) => indice);
  const offset = dia % listas.length;
  const rotadas = [...orden.slice(offset), ...orden.slice(0, offset)];

  const salida: ProductoCatalogo[] = [];
  let quedan = true;
  let vuelta = 0;
  while (quedan) {
    quedan = false;
    for (const indice of rotadas) {
      const lista = listas[indice];
      if (!lista) continue;
      const producto = lista[(vuelta + offset) % lista.length];
      if (producto && !salida.includes(producto)) {
        salida.push(producto);
        quedan = true;
      }
    }
    vuelta += 1;
    if (vuelta > productos.length + 2) break;
  }
  return salida;
}

/**
 * Cascada: fecha festiva activa > temporada > orden base vivo.
 * No filtra: devuelve todos los productos con stock, reordenados.
 */
export function priorizarCatalogo(
  productos: readonly ProductoCatalogo[],
  opciones: {
    hoyISO: string;
    ocasion?: OcasionEstacional | null;
    temporada?: TemporadaCatalogo | null;
  },
): ProductoCatalogo[] {
  const conStock = productos.filter((producto) => stock(producto) > 0);
  const base = ordenBaseVivo(conStock, opciones.hoyISO);
  const criterio = opciones.ocasion
    ? {
        categorias: opciones.ocasion.categorias,
        palabrasClave: opciones.ocasion.palabrasClave,
      }
    : opciones.temporada
      ? {
          categorias: opciones.temporada.categorias,
          palabrasClave: opciones.temporada.palabrasClave,
        }
      : null;

  if (!criterio) return base;

  return base
    .map((producto) => ({
      producto,
      puntaje: puntaje(producto, criterio.categorias, criterio.palabrasClave),
    }))
    .sort((a, b) => {
      if (a.puntaje !== b.puntaje) return b.puntaje - a.puntaje;
      return 0;
    })
    .map((fila) => fila.producto);
}

export { TEMPORADAS };
