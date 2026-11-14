import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * Contrato del SQL multi-tenant.
 *
 * Estos tests no tocan una base de datos: protegen el ENTREGABLE (el script que
 * se pega en Supabase) de una edición accidental. La verificación real de RLS
 * está en `supabase/tests/local/20_rls_verificacion.sql` (155 aserciones con
 * PostgreSQL 17 y usuarios impersonados).
 */

const raiz = new URL("../", import.meta.url);

function leer(ruta: string): string {
  return readFileSync(new URL(ruta, raiz), "utf8");
}

const SQL_SQL_EDITOR = "supabase/sql/multi-tenant-fase1.sql";
const SQL_MIGRACION = "supabase/migrations/20261115000000_multi_tenant.sql";

const TABLAS_CON_TENANT = [
  "clientes",
  "productos",
  "ventas",
  "venta_items",
  "cuotas",
  "pagos",
  "cash_closures",
] as const;

/** Comprime saltos de línea para que el script sea editable sin romper tests. */
function normalizar(sql: string): string {
  return sql.toLowerCase().replace(/\s+/g, " ");
}

const sql = leer(SQL_SQL_EDITOR);
const plano = normalizar(sql);

test("el script existe y tiene contenido real", () => {
  assert.ok(sql.length > 30_000, "el script parece vacío o truncado");
  assert.match(plano, /--\s*paula m control/, "falta el encabezado");
});

test("crea las tablas del tenant", () => {
  assert.match(
    plano,
    /create table if not exists public\.negocios \(/,
    "falta public.negocios",
  );
  assert.match(
    plano,
    /create table if not exists public\.miembros_negocio \(/,
    "falta public.miembros_negocio",
  );
  assert.match(
    plano,
    /create type public\.rol_negocio as enum \('admin', 'empleado', 'revendedor'\)/,
    "falta el enum de roles de negocio",
  );
});

test("las tablas de datos tienen negocio_id y clientes tiene creado_por", () => {
  for (const tabla of TABLAS_CON_TENANT) {
    assert.match(
      plano,
      new RegExp(
        `alter table public\\.${tabla} add column if not exists negocio_id`,
      ),
      `falta negocio_id en ${tabla}`,
    );
  }

  assert.match(
    plano,
    /alter table public\.clientes add column if not exists creado_por/,
    "falta clientes.creado_por (regla de la revendedora)",
  );
  assert.match(
    plano,
    /creado_por uuid/,
    "creado_por debe ser uuid (auth.uid())",
  );
});

test("activa RLS en las nueve tablas del modelo", () => {
  const tablas = [
    "negocios",
    "miembros_negocio",
    ...TABLAS_CON_TENANT,
  ];
  for (const tabla of tablas) {
    assert.match(
      plano,
      new RegExp(`alter table public\\.${tabla} enable row level security`),
      `falta RLS en ${tabla}`,
    );
  }
});

test("define las políticas clave por rol", () => {
  const politicas = [
    "mt_negocios_insert_propio",
    "mt_miembros_select_propio",
    "mt_miembros_insert_admin",
    "mt_productos_select_revendedor",
    "mt_productos_update_empleado",
    "mt_clientes_select_revendedor",
    "mt_clientes_insert_revendedor",
    "mt_clientes_update_empleado",
    "mt_ventas_select_revendedor",
    "mt_ventas_insert_revendedor",
    "mt_cuotas_select_revendedor",
    "mt_pagos_select_revendedor",
    "mt_cash_closures_select_admin",
  ];

  for (const politica of politicas) {
    assert.match(
      plano,
      new RegExp(`create policy ${politica} `),
      `falta la política ${politica}`,
    );
  }

  // La regla central de la revendedora: solo sus propios clientes.
  assert.match(
    plano,
    /creado_por = auth\.uid\(\)/,
    "la política de la revendedora debe comparar creado_por con auth.uid()",
  );
});

test("elimina las políticas viejas por user_id (si no, se suman y filtran)", () => {
  // El script dropea TODAS las políticas de las 9 tablas antes de recrearlas.
  assert.match(
    plano,
    /from pg_policies p where p\.schemaname = 'public' and p\.tablename = any/,
    "no se ve la limpieza dinámica de políticas viejas",
  );
  assert.match(plano, /drop policy if exists/, "no hay DROP POLICY IF EXISTS");
});

/** Quita comentarios `--` y `/* *\/` para no confundir la prosa con SQL real. */
function sinComentarios(texto: string): string {
  return texto
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n\r]*/g, " ");
}

test("es un script seguro: no borra tablas ni datos", () => {
  const codigo = normalizar(sinComentarios(sql));

  assert.doesNotMatch(codigo, /drop table/);
  assert.doesNotMatch(codigo, /truncate/);
  assert.doesNotMatch(codigo, /delete from/);
  assert.doesNotMatch(codigo, /drop schema/);
});

test("se ejecuta como una transacción y recarga el esquema de PostgREST", () => {
  assert.match(sql, /^\s*begin;/im, "falta BEGIN");
  assert.match(sql, /commit;/i, "falta COMMIT");
  assert.match(plano, /notify pgrst, 'reload schema'/, "falta el NOTIFY de PostgREST");
});

test("migración formal y script del SQL Editor son idénticos", () => {
  const migracion = leer(SQL_MIGRACION);
  assert.equal(
    migracion,
    sql,
    "las dos copias del SQL se desincronizaron: copiá de nuevo el script",
  );
});
