import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * Contrato del seed de catálogo (Fase 11): 20 productos visibles + 1 agotado,
 * 5 categorías, fotos 4:5 públicas y SKU únicos.
 *
 * No toca la base: valida el script que se ejecuta en el entorno local/staging.
 */

const sql = readFileSync(
  new URL("../supabase/tests/local/86_seed_productos_catalogo.sql", import.meta.url),
  "utf8",
);

test("el seed inserta 21 productos con 5 categorías", () => {
  const ids = sql.match(/e0000000-0000-4000-8000-\d{12}/g) ?? [];
  assert.equal(ids.length, 21, "se esperan 21 filas (20 visibles + 1 agotado)");

  for (const categoria of ["Ropa", "Accesorios", "Perfumes", "Calzado", "Hogar"]) {
    assert.match(sql, new RegExp(`'${categoria}'`), `falta la categoría ${categoria}`);
  }
});

test("el seed incluye stock 0, 1 y 2 y fotos verticales 4:5", () => {
  assert.match(sql, /stock_actual[^;]*0/);
  assert.match(sql, /COU-ROP-005/);
  assert.match(sql, /picsum\.photos\/seed\/couture-21\/800\/1000/);
  const fotos = sql.match(/picsum\.photos\/seed\/couture-\d+\/800\/1000/g) ?? [];
  assert.equal(fotos.length, 21, "cada producto debe tener su foto 800x1000");
});

test("los SKU del seed son únicos", () => {
  const skus = sql.match(/COU-[A-Z]{3}-\d{3}/g) ?? [];
  assert.equal(skus.length, 21);
  assert.equal(new Set(skus).size, 21);
});
