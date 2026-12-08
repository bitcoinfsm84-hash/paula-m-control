import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * Contrato del SQL del puente con GADU Turnos (Fase 109).
 *
 * No toca una base: protege el ENTREGABLE que se pega en Supabase de una
 * edición accidental (columna, CHECK de URL segura, RPCs y espejo de archivos).
 */

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

const MIGRACION =
  "supabase/migrations/20270141150000_puente_turnos_landing.sql";
const ESPEJO = "supabase/sql/fase109-puente-turnos-landing.sql";

const sql = leer(MIGRACION);
const plano = sql.toLowerCase().replace(/\s+/g, " ");

/** Quita comentarios `--` y `/* *\/` para no confundir prosa con SQL real. */
function sinComentarios(texto: string): string {
  return texto
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n\r]*/g, " ");
}

test("la migración y su copia espejo son idénticas", () => {
  assert.equal(leer(ESPEJO), sql);
});

test("agrega la columna con un CHECK de https público", () => {
  assert.match(
    plano,
    /alter table public\.negocios add column if not exists landing_url_turnos text/,
  );
  assert.match(plano, /negocios_landing_url_turnos_check/);
  assert.match(plano, /char_length\(landing_url_turnos\) between 12 and 500/);
  assert.match(plano, /landing_url_turnos ~\* '\^https:\/\/\[\^\[:space:\]<>"\]\+\$'/);
  assert.match(plano, /comment on column public\.negocios\.landing_url_turnos/);
});

test("reemplaza las tres RPC de la landing y expone url_turnos", () => {
  for (const funcion of [
    "mi_landing_propia",
    "guardar_mi_landing",
    "landing_publica",
  ]) {
    assert.match(
      plano,
      new RegExp(`create or replace function public\\.${funcion}\\(`),
      `falta recrear ${funcion}`,
    );
  }

  // Backoffice (get) y público (get): misma clave JSON.
  const lecturas = sql.match(/'url_turnos', v_fila\.landing_url_turnos/g) ?? [];
  assert.equal(lecturas.length, 2, "url_turnos debe leerse en las dos RPC de lectura");

  // Escritura + validación del lado servidor.
  assert.match(plano, /landing_url_turnos = v_url_turnos/);
  assert.match(plano, /v_url_turnos := nullif/);
  assert.match(plano, /motivo', 'url_invalida'/);
});

test("sigue siendo un script seguro y transaccional", () => {
  const codigo = sinComentarios(sql).toLowerCase();
  assert.doesNotMatch(codigo, /drop table/);
  assert.doesNotMatch(codigo, /truncate/);
  assert.doesNotMatch(codigo, /delete from/);
  assert.doesNotMatch(codigo, /drop column/);

  assert.match(plano, /notify pgrst, 'reload schema';/);
  assert.match(plano, /grant execute on function public\.landing_publica\(text\) to anon, authenticated/);
});
