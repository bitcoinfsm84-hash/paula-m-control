import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * Contrato de la Fase 91: `planes.precio_base_usd` + `planes_publicos()`
 * stable, con TTL en `unstable_cache`. No toca ninguna base: protege el
 * entregable SQL y su espejo.
 */

const raiz = new URL("../", import.meta.url);
const leer = (ruta: string) =>
  readFileSync(new URL(ruta, raiz), "utf8").trim();

const SQL = "supabase/sql/fase91-planes-usd-base.sql";
const MIGRACION = "supabase/migrations/20270136000000_planes_usd_base.sql";

test("la migración 91 es idéntica al SQL del editor", () => {
  assert.equal(leer(MIGRACION), leer(SQL));
});

test("la Fase 91 agrega el USD base y valida su rango", () => {
  const plano = leer(SQL).toLowerCase().replace(/\s+/g, " ");

  assert.match(
    plano,
    /alter table public\.planes add column if not exists precio_base_usd numeric/,
  );
  assert.match(plano, /planes_precio_base_usd_rango/);
  assert.match(plano, /precio_base_usd > 0 and precio_base_usd <= 100000/);
});

test("planes_publicos es stable (sólo lee) y devuelve el USD base", () => {
  const sql = leer(SQL);
  const plano = sql.toLowerCase().replace(/\s+/g, " ");

  assert.match(plano, /drop function if exists public\.planes_publicos\(\)/);
  assert.match(plano, /create or replace function public\.planes_publicos\(\)/);
  assert.match(plano, /language sql stable security definer/);
  assert.match(plano, /precio_base_usd numeric/);
  assert.match(plano, /p\.precio_base_usd::numeric as precio_base_usd/);
  // Conserva el catálogo de plazos de la Fase 89.
  assert.match(plano, /plazos jsonb/);
});

test("el editor y el guardado conocen el USD base", () => {
  const plano = leer(SQL).toLowerCase().replace(/\s+/g, " ");

  assert.match(plano, /'precio_usd_base', p\.precio_base_usd/);
  assert.match(plano, /p_precio_base_usd numeric default null/);
  assert.match(plano, /precio_base_usd = coalesce\(p_precio_base_usd, precio_base_usd\)/);
  assert.match(
    plano,
    /drop function if exists public\.guardar_plan_periodos_v2\(uuid, numeric, jsonb, jsonb\)/,
  );
  assert.match(plano, /notify pgrst, 'reload schema'/);
});
