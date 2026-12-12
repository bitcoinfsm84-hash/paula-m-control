import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

/**
 * P1: la atribución de una venta no depende de una consulta de red al crear
 * la venta offline. La validación definitiva queda en el trigger SQL, que
 * degrada un ref inválido a NULL sin romper el sync.
 */

test("crearVentaACreditoLocal conserva el UUID sin consultar al vendedor", () => {
  const useData = leer("src/hooks/useData.ts");
  assert.match(useData, /const origenRef = esUuid\(params\.origenRef\)/);
  assert.doesNotMatch(useData, /obtenerDatosVendedor/);
});

test("el trigger degrada un origen_ref inválido en vez de lanzar excepción", () => {
  const sql = leer(
    "supabase/migrations/20270141550000_ventas_origen_ref_degradar.sql",
  );
  assert.match(sql, /new\.origen_ref := null;/);
  assert.match(
    sql,
    /create or replace function public\.ventas_validar_origen_ref\(\)/,
  );
  assert.doesNotMatch(sql, /raise exception/i);
});

test("el espejo SQL de atribución es idéntico a la migración", () => {
  assert.equal(
    leer("supabase/migrations/20270141550000_ventas_origen_ref_degradar.sql"),
    leer("supabase/sql/fase120-ventas-origen-ref-degradar.sql"),
  );
});
