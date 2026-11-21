import { test } from "node:test";
import assert from "node:assert/strict";

import { problemasProducto } from "../src/lib/producto.ts";

/**
 * Bloque 1 (3.3) — detección de problemas de catálogo.
 */

const SANO = {
  precio_venta: 1000,
  categoria: "Accesorios",
  stock_actual: 5,
  oculto: false,
  oculto_hasta: null,
  imagen_url: "https://x/foto.jpg",
};

test("un producto sano no tiene problemas", () => {
  assert.deepEqual(problemasProducto(SANO), []);
});

test("detecta precio, categoría, stock e imagen", () => {
  const claves = problemasProducto({
    ...SANO,
    precio_venta: 0,
    categoria: "  ",
    stock_actual: 0,
    imagen_url: null,
  }).map((problema) => problema.clave);

  assert.deepEqual(claves, ["sin_precio", "sin_categoria", "stock_0", "sin_imagen"]);
});

test("detecta oculto activo y no oculto vencido", () => {
  assert.deepEqual(
    problemasProducto({ ...SANO, oculto: true }).map((p) => p.clave),
    ["oculto"],
  );
  assert.deepEqual(
    problemasProducto({
      ...SANO,
      oculto: true,
      oculto_hasta: "2000-01-01",
    }).map((p) => p.clave),
    [],
  );
});

test("tolera null y valores inválidos", () => {
  assert.deepEqual(problemasProducto(null), []);
  const claves = problemasProducto({ precio_venta: Number.NaN }).map(
    (problema) => problema.clave,
  );
  assert.ok(claves.includes("sin_precio"));
  assert.ok(claves.includes("sin_categoria"));
  assert.ok(claves.includes("stock_0"));
  assert.ok(claves.includes("sin_imagen"));
});
