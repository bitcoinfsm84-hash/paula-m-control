import { test } from "node:test";
import assert from "node:assert/strict";

import { fechaHoyBaseDatos, problemasProducto } from "../src/lib/producto.ts";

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
  cantidad_cuotas: 6,
  precio_cuotas: 7200,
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
  assert.ok(claves.includes("sin_cuotas"));
});

test("detecta plan de cuotas faltante o incompleto", () => {
  const sinCantidad = problemasProducto({
    ...SANO,
    cantidad_cuotas: null,
  }).map((p) => p.clave);
  assert.ok(sinCantidad.includes("sin_cuotas"));

  const sinMonto = problemasProducto({
    ...SANO,
    precio_cuotas: 0,
  }).map((p) => p.clave);
  assert.ok(sinMonto.includes("sin_cuotas"));

  const cantidadFueraDeRango = problemasProducto({
    ...SANO,
    cantidad_cuotas: 60,
  }).map((p) => p.clave);
  assert.ok(cantidadFueraDeRango.includes("sin_cuotas"));
});

test("detecta un plan de cuotas menor al contado", () => {
  const claves = problemasProducto({
    ...SANO,
    precio_cuotas: 900,
  }).map((p) => p.clave);
  assert.deepEqual(claves, ["cuotas_invalidas"]);
});

test("fechaHoyBaseDatos usa UTC (igual que current_date)", () => {
  // 23:30 en Argentina ya es el d�a siguiente en UTC.
  assert.equal(
    fechaHoyBaseDatos(new Date("2026-11-21T23:30:00-03:00")),
    "2026-11-22",
  );
  assert.equal(
    fechaHoyBaseDatos(new Date("2026-11-21T12:00:00-03:00")),
    "2026-11-21",
  );
});
