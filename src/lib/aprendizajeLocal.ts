// Sin dependencias de navegador al importar: los tests pueden inyectar storage.
import type { ProductoCatalogo } from "./catalogo.ts";

/**
 * Aprendizaje silencioso 100% local. Guarda sólo señales agregadas y anónimas
 * (ids, categorías y términos acotados) en localStorage. No viaja a Supabase.
 */
export const CLAVE_APRENDIZAJE = "pm:catalogo:aprendizaje:v1";
const MAX_CLAVES = 40;
const MAX_VALOR = 60;

export type SenalAprendizaje =
  | "producto"
  | "categoria"
  | "busqueda"
  | "ocasion"
  | "consulta";

export interface AprendizajeLocal {
  productos: Record<string, number>;
  categorias: Record<string, number>;
  busquedas: Record<string, number>;
  ocasiones: Record<string, number>;
  consultas: Record<string, number>;
  actualizadoEn: string | null;
}

export type AlmacenAprendizaje = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem"
>;

export function aprendizajeVacio(): AprendizajeLocal {
  return {
    productos: {},
    categorias: {},
    busquedas: {},
    ocasiones: {},
    consultas: {},
    actualizadoEn: null,
  };
}

function mapa(valor: unknown): Record<string, number> {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return {};
  const salida: Record<string, number> = {};
  for (const [clave, cantidad] of Object.entries(
    valor as Record<string, unknown>,
  ).slice(0, MAX_CLAVES)) {
    const limpia = String(clave ?? "").trim().slice(0, MAX_VALOR);
    const numero = Math.max(0, Math.trunc(Number(cantidad)));
    if (limpia && Number.isFinite(numero) && numero > 0) salida[limpia] = numero;
  }
  return salida;
}

function almacenar(
  almacen?: AlmacenAprendizaje | null,
): AlmacenAprendizaje | null {
  if (almacen) return almacen;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function normalizarAprendizaje(valor: unknown): AprendizajeLocal {
  if (!valor || typeof valor !== "object") return aprendizajeVacio();
  const fila = valor as Record<string, unknown>;
  return {
    productos: mapa(fila.productos),
    categorias: mapa(fila.categorias),
    busquedas: mapa(fila.busquedas),
    ocasiones: mapa(fila.ocasiones),
    consultas: mapa(fila.consultas),
    actualizadoEn:
      typeof fila.actualizadoEn === "string" && fila.actualizadoEn.trim()
        ? fila.actualizadoEn
        : null,
  };
}

export function leerAprendizaje(
  almacen?: AlmacenAprendizaje | null,
): AprendizajeLocal {
  const store = almacenar(almacen);
  if (!store) return aprendizajeVacio();
  try {
    return normalizarAprendizaje(
      JSON.parse(store.getItem(CLAVE_APRENDIZAJE) ?? "null"),
    );
  } catch {
    return aprendizajeVacio();
  }
}

function sumar(
  actual: Record<string, number>,
  clave: string,
  cantidad = 1,
): Record<string, number> {
  const limpia = String(clave ?? "").trim().slice(0, MAX_VALOR);
  if (!limpia) return actual;
  const siguiente = {
    ...actual,
    [limpia]: Math.min(999, (actual[limpia] ?? 0) + cantidad),
  };
  const entradas = Object.entries(siguiente)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_CLAVES);
  return Object.fromEntries(entradas);
}

export function registrarAprendizaje(
  tipo: SenalAprendizaje,
  valor: string | null | undefined,
  almacen?: AlmacenAprendizaje | null,
): AprendizajeLocal {
  const store = almacenar(almacen);
  const actual = leerAprendizaje(store);
  if (!valor) return actual;

  const siguiente: AprendizajeLocal = { ...actual };
  switch (tipo) {
    case "producto":
      siguiente.productos = sumar(actual.productos, valor);
      break;
    case "categoria":
      siguiente.categorias = sumar(actual.categorias, valor);
      break;
    case "busqueda":
      siguiente.busquedas = sumar(actual.busquedas, valor);
      break;
    case "ocasion":
      siguiente.ocasiones = sumar(actual.ocasiones, valor);
      break;
    case "consulta":
      siguiente.consultas = sumar(actual.consultas, valor);
      break;
  }
  siguiente.actualizadoEn = new Date().toISOString();

  if (store) {
    try {
      store.setItem(CLAVE_APRENDIZAJE, JSON.stringify(siguiente));
    } catch {
      /* storage bloqueado o lleno */
    }
  }
  return siguiente;
}

export function borrarAprendizaje(
  almacen?: AlmacenAprendizaje | null,
): void {
  const store = almacenar(almacen);
  if (!store) return;
  try {
    store.removeItem(CLAVE_APRENDIZAJE);
  } catch {
    /* sin storage */
  }
}

const PREFERENCIAS_INTENCION: Record<string, string[]> = {
  "para-mi": ["Perfumes", "Ropa", "Accesorios", "Calzado"],
  "para-regalar": ["Perfumes", "Accesorios", "Juguetes", "Regalos"],
  "hogar-familia": ["Hogar", "Bazar & Hogar", "Blanquería", "Cocina"],
  "estilo-masculino": ["Ropa", "Calzado", "Accesorios", "Perfumes"],
  "estilo-femenino": ["Ropa", "Calzado", "Accesorios", "Perfumes"],
  unisex: ["Ropa", "Calzado", "Accesorios", "Perfumes"],
  "solo-para-mi": ["Perfumes", "Accesorios", "Ropa"],
  "en-pareja": ["Hogar", "Bazar & Hogar", "Blanquería"],
  "padre-madre-familia": ["Hogar", "Juguetes", "Bebés", "Blanquería"],
};

function normalizarCategoria(valor: string | null | undefined): string {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

export function afinidadProducto(
  producto: Pick<ProductoCatalogo, "id" | "categoria" | "nombre">,
  aprendizaje: AprendizajeLocal,
  intenciones: readonly string[] = [],
): number {
  const categoria = normalizarCategoria(producto.categoria);
  let puntaje = (aprendizaje.productos[producto.id] ?? 0) * 6;
  puntaje += (aprendizaje.categorias[categoria] ?? 0) * 3;
  puntaje += (aprendizaje.consultas[producto.id] ?? 0) * 4;
  for (const intencion of intenciones) {
    const categorias = PREFERENCIAS_INTENCION[intencion] ?? [];
    if (categorias.some((fila) => normalizarCategoria(fila) === categoria)) {
      puntaje += 2;
    }
  }
  return puntaje;
}

/** Reordena sin quitar productos: la base común y el filtro siguen intactos. */
export function ordenarPorAfinidad<T extends Pick<ProductoCatalogo, "id" | "categoria" | "nombre">>(
  productos: readonly T[],
  aprendizaje: AprendizajeLocal,
  intenciones: readonly string[] = [],
): T[] {
  const puntuados = productos.map((producto, indice) => ({
    producto,
    indice,
    puntaje: afinidadProducto(producto, aprendizaje, intenciones),
  }));
  if (!puntuados.some((fila) => fila.puntaje > 0)) return [...productos];
  return puntuados
    .sort(
      (a, b) =>
        b.puntaje - a.puntaje ||
        a.indice - b.indice,
    )
    .map((fila) => fila.producto);
}
