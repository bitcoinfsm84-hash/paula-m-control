import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ideasParaRegalar,
  relacionadosAmpliadosDe,
} from "../src/lib/descubrimiento.ts";
import type { ProductoCatalogo } from "../src/lib/catalogo.ts";

function producto(extra: Partial<ProductoCatalogo>): ProductoCatalogo {
  return {
    id: "p",
    nombre: "Producto",
    categoria: "Accesorios",
    descripcion: null,
    precio_venta: 1000,
    stock_actual: 5,
    imagen_url: null,
    ...extra,
  };
}

const actual = producto({ id: "actual", nombre: "Aros de plata", categoria: "Accesorios" });

const catalogo = [
  actual,
  producto({ id: "misma", nombre: "Cartera de cuero", categoria: "Accesorios", precio_venta: 5000 }),
  producto({ id: "misma2", nombre: "Pañuelo de seda", categoria: "Accesorios", precio_venta: 2000 }),
  producto({ id: "otra", nombre: "Perfume floral", categoria: "Perfumes", precio_venta: 3000, etiquetas: ["regalo"] }),
  producto({ id: "sin-stock", nombre: "Aros agotados", categoria: "Accesorios", stock_actual: 0 }),
  producto({ id: "herramienta", nombre: "Taladro", categoria: "Herramientas", precio_venta: 10000 }),
];

test("relacionados ampliados excluyen el actual y los productos sin stock", () => {
  const resultado = relacionadosAmpliadosDe(catalogo, actual, 8);
  const ids = resultado.map((fila) => fila.id);

  assert.equal(ids.includes("actual"), false);
  assert.equal(ids.includes("sin-stock"), false);
  assert.equal(ids[0], "misma2"); // misma categoría y más barato
  assert.ok(ids.includes("misma"));
});

test("ideas para regalar no repiten actual/relacionados y priorizan variedad", () => {
  const resultado = ideasParaRegalar(catalogo, actual, ["misma", "misma2"], 3);
  const ids = resultado.map((fila) => fila.id);

  assert.equal(ids.includes("actual"), false);
  assert.equal(ids.includes("misma"), false);
  assert.equal(ids.includes("misma2"), false);
  assert.equal(ids.includes("sin-stock"), false);
  assert.ok(ids.includes("otra"));
  assert.ok(ids.length <= 3);
});
