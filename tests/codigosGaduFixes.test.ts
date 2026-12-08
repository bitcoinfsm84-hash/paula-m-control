import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("la migración 107 espeja y corrige reutilización, vencimiento y Founder", () => {
  const sql = leer("supabase/migrations/20270141130000_codigos_gadu_fixes.sql");
  const espejo = leer("supabase/sql/fase107-codigos-gadu-fixes.sql");

  assert.equal(sql.trim(), espejo.trim());
  assert.match(sql, /create or replace function public\.admin_generar_codigo_gadu/);
  assert.match(sql, /create or replace function public\.admin_rehabilitar_gadu/);
  assert.match(sql, /create or replace function public\.admin_codigo_gadu/);
  assert.match(sql, /set plan_id = v_plan\.id/);
  assert.match(sql, /interval '365 days'/);
  assert.match(sql, /expira_en = greatest/);
  assert.match(sql, /motivo', 'es_founder'/);
  assert.match(sql, /revoke all on function public\.admin_codigo_gadu\(uuid\)/);
  assert.match(sql, /notify pgrst, 'reload schema';/);
});

test("el cliente lee fecha_corte_real y puede consultar el código existente", () => {
  const nube = leer("src/lib/cuponesNube.ts");

  assert.match(
    nube,
    /fechaCorteReal:\s*texto\(fila\.fecha_corte_real\)\s*\?\?\s*texto\(fila\.fecha_vencimiento\)/,
  );
  assert.match(nube, /consultarCodigoGadu/);
  assert.match(nube, /rpc\("admin_codigo_gadu"/);
  assert.match(nube, /plan_codigo/);
});

test("la tarjeta muestra el código existente y no promete generarlo", () => {
  const card = leer("src/components/superadmin/codigo-gadu-card.tsx");

  assert.match(card, /consultarCodigoGadu/);
  assert.match(card, /useEffect/);
  assert.match(card, /Código del negocio/);
  assert.match(card, /Actualizar código/);
  assert.match(card, /Buscando el código existente/);
});

test("el canje muestra la fecha visible en lugar del conteo fijo", () => {
  const pagina = leer("src/app/suscripcion/page.tsx");

  assert.match(pagina, /resultado\.fechaVisibleHasta/);
  assert.match(pagina, /Tu ciclo visible queda hasta el/);
});
