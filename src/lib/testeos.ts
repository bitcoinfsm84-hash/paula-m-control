/** Tipos y saneamiento puro del testeo de productos (Fase 69). */

export type TipoReaccionTesteo = "corazon" | "fuego" | "compartido";

export interface ItemTesteo {
  productoId: string;
  nombre: string;
  imagenUrl: string | null;
  imagenes: string[];
  etiquetas: string[];
  corazones: number;
  fuegos: number;
  compartidos: number;
  mensajes: number;
}

export interface TesteoPublico {
  id: string;
  pregunta: string;
  items: ItemTesteo[];
}

export interface MensajeTesteoAdmin {
  productoId: string;
  mensaje: string;
  creadoEn: string;
}

export interface TesteoAdmin {
  id: string;
  negocioId: string;
  pregunta: string;
  activo: boolean;
  creadoEn: string;
  items: ItemTesteo[];
  mensajes: MensajeTesteoAdmin[];
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function numero(valor: unknown): number {
  const n = Number(valor);
  return Number.isFinite(n) ? n : 0;
}

function objeto(valor: unknown): Record<string, unknown> | null {
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : null;
}

export function itemTesteoDesde(valor: unknown): ItemTesteo | null {
  const fila = objeto(valor);
  if (!fila) return null;
  const productoId = texto(fila.producto_id ?? fila.productoId);
  const nombre = texto(fila.nombre);
  if (!productoId || !nombre) return null;
  return {
    productoId,
    nombre,
    imagenUrl: texto(fila.imagen_url ?? fila.imagenUrl),
    imagenes: Array.isArray(fila.imagenes)
      ? fila.imagenes.map((url) => String(url ?? "")).filter(Boolean)
      : [],
    etiquetas: Array.isArray(fila.etiquetas)
      ? fila.etiquetas.map((etiqueta) => String(etiqueta ?? "")).filter(Boolean)
      : [],
    corazones: numero(fila.corazones),
    fuegos: numero(fila.fuegos),
    compartidos: numero(fila.compartidos),
    mensajes: numero(fila.mensajes),
  };
}

export function parseTesteo(valor: unknown): TesteoPublico | null {
  const fila = objeto(valor);
  if (!fila) return null;
  const id = texto(fila.id);
  const pregunta = texto(fila.pregunta);
  if (!id || !pregunta || !Array.isArray(fila.items)) return null;
  const items = fila.items
    .map(itemTesteoDesde)
    .filter((item): item is ItemTesteo => item !== null);
  return items.length > 0 ? { id, pregunta, items } : null;
}

/** Texto plano, sin etiquetas, controles ni espacios repetidos. */
export function sanitizarMensajeTesteo(mensaje: string): string {
  return mensaje
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function validarMensajeTesteo(
  mensaje: string,
): { ok: true; texto: string } | { ok: false; error: string } {
  const texto = sanitizarMensajeTesteo(mensaje);
  if (!texto) return { ok: false, error: "Escribí un mensaje." };
  if (texto.length > 140) {
    return { ok: false, error: "El mensaje no puede superar 140 caracteres." };
  }
  return { ok: true, texto };
}
