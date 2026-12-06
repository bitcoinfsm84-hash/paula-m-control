import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("la migración free-aware permite Freemium sin debilitar planes pagos", () => {
  const migracion = leer(
    "supabase/migrations/20270125120000_planes_free_constraints.sql",
  );

  assert.match(migracion, /drop constraint if exists planes_precio_usd_rango/);
  assert.match(
    migracion,
    /drop constraint if exists planes_precios_periodos_rango/,
  );
  assert.match(migracion, /precio_usd = 0/);
  assert.match(migracion, /between 1000 and 5000000/);
  assert.doesNotMatch(migracion, /^\s*add constraint if not exists/im);
});

test("Fase 81 no genera períodos en cero para Freemium", () => {
  const sql = leer("supabase/sql/fase81-descuentos-periodos.sql");
  const migracion = leer(
    "supabase/migrations/20270126000000_descuentos_periodos.sql",
  );

  for (const fuente of [sql, migracion]) {
    assert.match(fuente, /p\.precio_usd > 0/);
    assert.match(fuente, /where not \(p\.precios_periodos \? '120'\)/);
  }
});

test("Fase 82 usa DROP/ADD válido y permite Freemium", () => {
  const sql = leer("supabase/sql/fase82-blindaje-rangos-honeypots.sql");
  const migracion = leer(
    "supabase/migrations/20270127000000_blindaje_rangos_honeypots.sql",
  );

  for (const fuente of [sql, migracion]) {
    assert.match(fuente, /drop constraint if exists planes_precio_usd_rango/);
    assert.match(
      fuente,
      /drop constraint if exists planes_precios_periodos_rango/,
    );
    assert.match(fuente, /precio_usd = 0/);
    assert.doesNotMatch(fuente, /^\s*add constraint if not exists/im);
  }
});
