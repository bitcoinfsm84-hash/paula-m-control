import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * Inventario estático de la Fase 118 (SuperAdmin AAL2).
 *
 * No prueba el flujo MFA real; cubre que:
 * - las 4 migraciones tengan espejo idéntico;
 * - la base de rol/bootstrap no se reemplace;
 * - las políticas y RPC usen es_superadmin_aal2();
 * - gastos_select_admin quede documentada como excepción.
 */

const leer = (ruta: string) => readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

const PARES = [
  [
    "supabase/migrations/20270141500000_superadmin_aal2_base.sql",
    "supabase/sql/fase118a-superadmin-aal2-base.sql",
  ],
  [
    "supabase/migrations/20270141510000_superadmin_aal2_rpc_core.sql",
    "supabase/sql/fase118b-superadmin-aal2-rpc-core.sql",
  ],
  [
    "supabase/migrations/20270141520000_superadmin_aal2_rpc_planes.sql",
    "supabase/sql/fase118c-superadmin-aal2-rpc-planes.sql",
  ],
  [
    "supabase/migrations/20270141530000_superadmin_aal2_rpc_cobros_soporte.sql",
    "supabase/sql/fase118d-superadmin-aal2-rpc-cobros-soporte.sql",
  ],
] as const;

test("las 4 migraciones AAL2 y sus espejos son idénticos", () => {
  for (const [migracion, espejo] of PARES) {
    assert.equal(
      leer(migracion),
      leer(espejo),
      `${espejo} no coincide con ${migracion}`,
    );
  }
});

test("el helper AAL2 no reemplaza la base de rol ni el bootstrap", () => {
  const base = leer(PARES[0][0]);

  assert.match(
    base,
    /create or replace function public\.es_superadmin_aal2\(\)/,
  );
  assert.match(base, /coalesce\(auth\.jwt\(\) ->> 'aal', 'aal1'\) = 'aal2'/);
  assert.doesNotMatch(
    base,
    /create or replace function public\.es_superadmin\(\)/,
  );
  assert.doesNotMatch(base, /alter policy usuarios_select_propio/i);
  assert.doesNotMatch(
    base,
    /create or replace function public\.reclamar_superadmin/i,
  );
});

test("la base altera las políticas de superadmin y saltea las ausentes", () => {
  const base = leer(PARES[0][0]);

  for (const politica of [
    "mt_negocios_select_superadmin",
    "mt_miembros_select_superadmin",
    "mt_miembros_insert_superadmin",
    "f4_planes_update_superadmin",
    "f4_suscripciones_select_superadmin",
    "cp_select_superadmin",
    "ss_select_dueno_o_super",
    "lr_select_admin_o_rev",
    "apps_insert_super",
    "apps_update_super",
    "apps_delete_super",
    "impersonaciones_select_super",
    "usuarios_select_super",
    "usuarios_update_super",
  ]) {
    assert.match(base, new RegExp(politica), `falta ${politica}`);
  }

  assert.match(base, /from pg_policies/);
  assert.match(base, /if not exists \(/);
});

test("gastos_select_admin queda como excepción intacta", () => {
  const base = leer(PARES[0][0]);
  const gastos = leer("supabase/migrations/20261224000000_gastos_proveedores.sql");

  assert.match(base, /gastos_select_admin no se toca/i);
  assert.doesNotMatch(base, /alter policy gastos_select_admin/i);
  assert.match(gastos, /gastos_select_admin/);
  assert.match(gastos, /public\.es_superadmin\(\)/);
});

test("ninguna RPC AAL2 conserva la checada de rol sola", () => {
  const rpc = PARES.slice(1)
    .map(([migracion]) => leer(migracion))
    .join("\n");

  assert.match(rpc, /public\.es_superadmin_aal2\(\)/);
  assert.doesNotMatch(rpc, /public\.es_superadmin\(\)/);
});

test("las RPC clave están cubiertas", () => {
  const rpc = PARES.slice(1)
    .map(([migracion]) => leer(migracion))
    .join("\n");

  for (const nombre of [
    "admin_negocios",
    "admin_marcar_plan",
    "contratar_plan_pro",
    "admin_suscripciones_resumen",
    "admin_tramos_pro",
    "proteger_plan_negocio",
    "crear_solicitud_soporte",
  ]) {
    assert.match(rpc, new RegExp(`create or replace function public\\.${nombre}`));
  }
});

test("las APIs y la Edge Function de SuperAdmin exigen AAL2", () => {
  const demo = leer("src/app/api/superadmin/demo/route.ts");
  const publish = leer("src/app/api/superadmin/demo/publish/route.ts");
  const impersonar = leer("supabase/functions/impersonar/index.ts");

  for (const fuente of [demo, publish, impersonar]) {
    assert.match(fuente, /getAuthenticatorAssuranceLevel/);
    assert.match(fuente, /currentLevel/);
    assert.match(fuente, /aal2/);
  }
  assert.match(impersonar, /Necesitás verificar el segundo factor/);
});
