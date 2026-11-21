/**
 * Sondeos de demanda (Fase 64 / F3b) — piezas puras.
 *
 * Sin identidad: sólo pregunta, opciones y votos agregados.
 */

export interface OpcionSondeo {
  texto: string;
  votos: number;
}

export interface SondeoPublico {
  id: string;
  pregunta: string;
  opciones: OpcionSondeo[];
  total: number;
}

export const MAX_OPCIONES_SONDEO = 6;
export const MIN_OPCIONES_SONDEO = 2;

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function numero(valor: unknown): number {
  const n = Number(valor);
  return Number.isFinite(n) ? n : 0;
}

export function parseSondeo(valor: unknown): SondeoPublico | null {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return null;
  const fila = valor as Record<string, unknown>;
  const id = texto(fila.id);
  const pregunta = texto(fila.pregunta);
  if (!id || !pregunta || !Array.isArray(fila.opciones)) return null;

  const opciones: OpcionSondeo[] = [];
  for (const cruda of fila.opciones) {
    if (!cruda || typeof cruda !== "object" || Array.isArray(cruda)) continue;
    const objeto = cruda as Record<string, unknown>;
    const textoOpcion = texto(objeto.texto);
    if (!textoOpcion) continue;
    opciones.push({
      texto: textoOpcion,
      votos: Math.max(0, Math.trunc(numero(objeto.votos))),
    });
  }

  if (opciones.length < MIN_OPCIONES_SONDEO || opciones.length > MAX_OPCIONES_SONDEO) {
    return null;
  }

  const total = opciones.reduce((suma, opcion) => suma + opcion.votos, 0);
  return { id, pregunta, opciones, total };
}

/** Texto libre → hasta 6 opciones únicas (coma o salto de línea). */
export function normalizarOpcionesSondeo(valor: unknown): string[] {
  const crudo = String(valor ?? "");
  const vistas = new Set<string>();
  const opciones: string[] = [];

  for (const parte of crudo.split(/[\n,;]+/)) {
    const texto = parte.replace(/\s+/g, " ").trim();
    if (!texto || texto.length > 80) continue;
    const clave = texto.toLowerCase();
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    opciones.push(texto);
    if (opciones.length >= MAX_OPCIONES_SONDEO) break;
  }

  return opciones;
}

/** Porcentaje entero de una opción sobre el total (0 si no hay votos). */
export function porcentajeSondeo(votos: number, total: number): number {
  const totalValido = Number.isFinite(total) ? Math.max(0, total) : 0;
  if (totalValido <= 0) return 0;
  const valor = Math.max(0, Number.isFinite(votos) ? votos : 0);
  return Math.round((valor / totalValido) * 100);
}

/** Votos actualizados tras votar la opción indicada. */
export function sumarVotoSondeo(
  votos: readonly number[],
  opcion: number,
): number[] {
  return votos.map((valor, indice) =>
    indice === opcion ? Math.max(0, valor) + 1 : Math.max(0, valor),
  );
}
