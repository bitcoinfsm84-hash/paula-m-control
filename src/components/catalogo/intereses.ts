// Imports relativos: se testea con node --test (sin alias `@/`).
import type { ProductoCatalogo } from "../../lib/catalogo.ts";

/**
 * Intereses opcionales del comprador (Fase 58 / P4).
 *
 * Se guardan **sólo en el dispositivo** (`localStorage`): categorías y un texto
 * libre. No se piden nombre, email, teléfono ni IP; no viaja nada a Supabase.
 */

export const CLAVE_INTERESES = "pm:catalogo:intereses";
export const MAX_CATEGORIAS = 10;
export const MAX_TEXTO_INTERES = 200;
const MAX_CATEGORIA = 40;

export const INTENCIONES_RAPIDAS = [
  { id: "para-mi", etiqueta: "Para mí", categorias: ["Perfumes", "Ropa", "Accesorios"] },
  { id: "para-regalar", etiqueta: "Para regalar", categorias: ["Regalos", "Perfumes", "Accesorios", "Juguetes"] },
  { id: "hogar-familia", etiqueta: "Hogar y familia", categorias: ["Hogar", "Bazar & Hogar", "Blanquería", "Cocina"] },
] as const;

export const PERFILES_RAPIDOS = [
  { id: "estilo-masculino", etiqueta: "Estilo masculino" },
  { id: "estilo-femenino", etiqueta: "Estilo femenino" },
  { id: "unisex", etiqueta: "Unisex" },
  { id: "solo-para-mi", etiqueta: "Solo / para mí" },
  { id: "en-pareja", etiqueta: "En pareja" },
  { id: "padre-madre-familia", etiqueta: "Padre / Madre / Familia" },
] as const;

export const INTENCIONES_VALIDAS = [
  ...INTENCIONES_RAPIDAS,
  ...PERFILES_RAPIDOS,
] as const;

export interface InteresesComprador {
  categorias: string[];
  intenciones: string[];
  texto: string;
  actualizadoEn: string | null;
}

/** Subconjunto de `Storage` que usamos (inyectable en tests). */
export type AlmacenIntereses = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function interesesVacios(): InteresesComprador {
  return { categorias: [], intenciones: [], texto: "", actualizadoEn: null };
}

/** Limpia un texto libre: sin control/HTML, espacios colapsados y tope. */
function limpiarTexto(valor: unknown, maximo: number): string {
  return String(valor ?? "")
    .replace(/[\u0000-\u001f\u007f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maximo);
}

/** Clave de comparación sin acentos ni mayúsculas. */
export function claveCategoria(valor: string | null | undefined): string {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Normaliza lo leído de `localStorage` (o de un formulario).
 *
 * Deduplica categorías, descarta vacías, aplica topes y saneo. Nunca lanza.
 */
export function normalizarIntereses(valor: unknown): InteresesComprador {
  if (!valor || typeof valor !== "object") return interesesVacios();

  const fila = valor as { categorias?: unknown; intenciones?: unknown; texto?: unknown; actualizadoEn?: unknown };
  const vistos = new Set<string>();
  const categorias: string[] = [];
  const intencionesValidas = new Set<string>(
    INTENCIONES_VALIDAS.map((intencion) => intencion.id),
  );
  const intenciones = Array.isArray(fila.intenciones)
    ? Array.from(
        new Set(
          fila.intenciones
            .map((item) => String(item ?? "").trim().toLowerCase())
            .filter((item) => intencionesValidas.has(item)),
        ),
      ).slice(0, 4)
    : [];

  if (Array.isArray(fila.categorias)) {
    for (const item of fila.categorias) {
      const limpia = limpiarTexto(item, MAX_CATEGORIA);
      const clave = claveCategoria(limpia);
      if (!clave || vistos.has(clave)) continue;
      vistos.add(clave);
      categorias.push(limpia);
      if (categorias.length >= MAX_CATEGORIAS) break;
    }
  }

  const texto = limpiarTexto(fila.texto, MAX_TEXTO_INTERES);
  const actualizadoEn =
    typeof fila.actualizadoEn === "string" && fila.actualizadoEn.trim()
      ? fila.actualizadoEn.trim()
      : null;

  return { categorias, intenciones, texto, actualizadoEn };
}

/** ¿No hay nada guardado? */
export function interesesVaciosDe(intereses: InteresesComprador): boolean {
  return (
    intereses.categorias.length === 0 &&
    intereses.intenciones.length === 0 &&
    !intereses.texto
  );
}

function almacenar(
  almacen?: AlmacenIntereses | null,
): AlmacenIntereses | null {
  if (almacen) return almacen;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Lee los intereses guardados (vacíos si no hay, está roto o falla). */
export function leerIntereses(
  almacen?: AlmacenIntereses | null,
): InteresesComprador {
  const store = almacenar(almacen);
  if (!store) return interesesVacios();
  try {
    return normalizarIntereses(JSON.parse(store.getItem(CLAVE_INTERESES) ?? "null"));
  } catch {
    return interesesVacios();
  }
}

/** Guarda los intereses (silencioso si el navegador bloquea el storage). */
export function guardarIntereses(
  intereses: unknown,
  almacen?: AlmacenIntereses | null,
): InteresesComprador {
  const limpios = normalizarIntereses(intereses);
  const payload: InteresesComprador = {
    ...limpios,
    actualizadoEn: new Date().toISOString(),
  };
  const store = almacenar(almacen);
  if (!store) return payload;
  try {
    store.setItem(CLAVE_INTERESES, JSON.stringify(payload));
  } catch {
    /* modo privado / storage lleno */
  }
  return payload;
}

/** Borra los intereses del dispositivo. */
export function borrarIntereses(almacen?: AlmacenIntereses | null): void {
  const store = almacenar(almacen);
  if (!store) return;
  try {
    store.removeItem(CLAVE_INTERESES);
  } catch {
    /* sin storage */
  }
}

/**
 * ¿El producto coincide con las categorías elegidas?
 *
 * Sin categorías no hay filtro (devuelve `false`: "Ver lo que me interesa"
 * sólo tiene sentido con categorías).
 */
export function coincideInteres(
  producto: Pick<ProductoCatalogo, "categoria">,
  intereses: Pick<InteresesComprador, "categorias">,
): boolean {
  const categorias = intereses.categorias ?? [];
  if (categorias.length === 0) return false;
  const clave = claveCategoria(producto.categoria);
  if (!clave) return false;
  return categorias.some((categoria) => claveCategoria(categoria) === clave);
}

/** Filtra el catálogo por las categorías de interés (vacío = todo). */
export function filtrarPorIntereses<T extends Pick<ProductoCatalogo, "categoria">>(
  productos: readonly T[],
  intereses: Pick<InteresesComprador, "categorias">,
): T[] {
  const categorias = intereses.categorias ?? [];
  if (categorias.length === 0) return [...productos];
  return productos.filter((producto) => coincideInteres(producto, intereses));
}
