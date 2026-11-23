import {
  OCASIONES_INTERNAS,
  PREFIJO_OCASION_INTERNA,
  etiquetaOcasionInterna,
} from "./calendarioEstacional.ts";

export const CLAVE_OCASIONES_PERSONALIZADAS = "pm:catalogo:ocasiones-internas";
const MAX_OCASIONES = 30;

export interface OcasionInternaPersonalizada {
  id: string;
  etiqueta: string;
}

export type AlmacenOcasiones = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function normalizarIdOcasion(valor: string): string | null {
  const normalizado = String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return normalizado.length >= 2 ? normalizado : null;
}

export function crearOcasionInterna(
  etiqueta: string,
): OcasionInternaPersonalizada | null {
  const limpia = String(etiqueta ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
  const id = normalizarIdOcasion(limpia);
  if (!id) return null;
  return { id, etiqueta: limpia };
}

export function tagOcasionPersonalizada(
  ocasion: OcasionInternaPersonalizada,
): string {
  return etiquetaOcasionInterna(ocasion.id);
}

export function etiquetaVisibleOcasion(
  id: string,
  personalizadas: readonly OcasionInternaPersonalizada[] = [],
): string {
  return (
    OCASIONES_INTERNAS.find((fila) => fila.id === id)?.etiqueta ??
    personalizadas.find((fila) => fila.id === id)?.etiqueta ??
    id.replace(/-/g, " ")
  );
}

function almacenar(almacen?: AlmacenOcasiones | null): AlmacenOcasiones | null {
  if (almacen) return almacen;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function normalizarOcasionesPersonalizadas(
  valor: unknown,
): OcasionInternaPersonalizada[] {
  if (!Array.isArray(valor)) return [];
  const vistos = new Set<string>();
  const salida: OcasionInternaPersonalizada[] = [];
  for (const item of valor) {
    if (!item || typeof item !== "object") continue;
    const fila = item as { id?: unknown; etiqueta?: unknown };
    const id = normalizarIdOcasion(String(fila.id ?? ""));
    const etiqueta = String(fila.etiqueta ?? "").trim();
    if (!id || !etiqueta || vistos.has(id)) continue;
    if ((OCASIONES_INTERNAS as readonly { id: string }[]).some((o) => o.id === id)) continue;
    vistos.add(id);
    salida.push({ id, etiqueta: etiqueta.slice(0, 40) });
    if (salida.length >= MAX_OCASIONES) break;
  }
  return salida;
}

export function leerOcasionesPersonalizadas(
  almacen?: AlmacenOcasiones | null,
): OcasionInternaPersonalizada[] {
  const store = almacenar(almacen);
  if (!store) return [];
  try {
    return normalizarOcasionesPersonalizadas(
      JSON.parse(store.getItem(CLAVE_OCASIONES_PERSONALIZADAS) ?? "null"),
    );
  } catch {
    return [];
  }
}

export function guardarOcasionPersonalizada(
  ocasion: OcasionInternaPersonalizada,
  almacen?: AlmacenOcasiones | null,
): OcasionInternaPersonalizada[] {
  const actuales = leerOcasionesPersonalizadas(almacen);
  const siguientes = actuales.some((fila) => fila.id === ocasion.id)
    ? actuales
    : [...actuales, ocasion].slice(-MAX_OCASIONES);
  const store = almacenar(almacen);
  if (!store) return siguientes;
  try {
    store.setItem(CLAVE_OCASIONES_PERSONALIZADAS, JSON.stringify(siguientes));
  } catch {
    /* storage bloqueado */
  }
  return siguientes;
}

export function etiquetasDeOcasiones(ids: readonly string[]): string[] {
  return ids.map((id) => `${PREFIJO_OCASION_INTERNA}${id}`);
}
