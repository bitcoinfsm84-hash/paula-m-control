import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("la migración de PIN agrega intentos y no borra la columna legacy", () => {
  const sql = leer("supabase/migrations/20270141010000_pin_hardening.sql");

  assert.match(sql, /create table if not exists public\.pin_intentos/);
  assert.match(sql, /pin_bloqueado/);
  assert.match(sql, /set search_path = public, pg_temp/);
  assert.match(sql, /pin_contabilidad/);
  assert.doesNotMatch(sql, /alter table public\.negocios\s+drop column pin_contabilidad/i);
});

test("la migración de usuarios define RLS y 4 políticas", () => {
  const sql = leer(
    "supabase/migrations/20270141000000_hardening_usuarios_rls.sql",
  );

  assert.match(sql, /enable row level security/);
  assert.match(sql, /usuarios_select_propio/);
  assert.match(sql, /usuarios_select_super/);
  assert.match(sql, /usuarios_insert_propio/);
  assert.match(sql, /usuarios_update_super/);
  assert.match(sql, /rol = 'user'/);
  assert.match(sql, /revoke delete on public\.usuarios/);
});

test("el bootstrap de superadmin exige allowlist y no permite auto-reclamo", () => {
  const sql = leer(
    "supabase/migrations/20270141040000_superadmin_bootstrap.sql",
  );

  assert.match(sql, /superadmin_bootstrap/);
  assert.match(sql, /auth\.jwt\(\) ->> 'email'/);
  assert.match(sql, /bootstrap_no_autorizado/);
  assert.match(sql, /ya_existe_superadmin/);
});

test("las políticas de eventos no usan auth.role()", () => {
  const sql = leer("supabase/migrations/20270141020000_eventos_rls.sql");
  const codigo = sql
    .split("\n")
    .filter((linea) => !linea.trim().startsWith("--"))
    .join("\n");

  assert.doesNotMatch(codigo, /auth\.role\(\)/);
  assert.match(sql, /es_admin_negocio/);
  assert.match(sql, /rol_en_negocio\(negocio_id\) = 'empleado'/);
});

test("handle_new_user fija search_path", () => {
  const sql = leer(
    "supabase/migrations/20270141030000_hardening_search_path.sql",
  );

  assert.match(sql, /alter function public\.handle_new_user\(\)/);
  assert.match(sql, /set search_path = public, pg_temp/);
});

test("el cliente de PIN y la UI manejan bloqueo temporal", () => {
  const pin = leer("src/lib/pinNube.ts");
  const boveda = leer("src/components/balance/balance-vault.tsx");
  const usuarios = leer("src/lib/usuariosNube.ts");

  assert.match(pin, /reintentarEnSegundos/);
  assert.match(pin, /pin_bloqueado/);
  assert.match(boveda, /Demasiados intentos/);
  assert.match(usuarios, /bootstrap_no_autorizado/);
});
