import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DESCUENTO_COMBO_SUGERIDO,
  nombrePropuestoCombo,
  resumenPropuestaCombo,
  textoPropuestaCombo,
  validarBorradorCombo,
} from "../src/lib/propuestasCombo.ts";
import type { ProductoCatalogo } from "../src/lib/catalogo.ts";

function producto(extra: Partial<ProductoCatalogo>): ProductoCatalogo {
  return {
    id: "p",
    nombre: "Producto",
    categoria: "General",
    descripcion: null,
    precio_venta: 1000,
    stock_actual: 5,
    imagen_url: null,
    ...extra,
  };
}

const reposera = producto({ id: "reposera", nombre: "Reposera", precio_venta: 20000 });
const mate = producto({ id: "mate", nombre: "Mate", precio_venta: 5000 });
const ojotas = producto({ id: "ojotas", nombre: "Ojotas", precio_venta: 10000 });

test("resume la selección y calcula el 10% sugerido sin cobrar", () => {
  const items = [
    { producto: reposera, cantidad: 1 },
    { producto: mate, cantidad: 2 },
  ];
  const resumen = resumenPropuestaCombo(items);

  assert.equal(resumen.productos, 2);
  assert.equal(resumen.unidades, 3);
  assert.equal(resumen.subtotal, 30000);
  assert.equal(resumen.descuentoPct, DESCUENTO_COMBO_SUGERIDO);
  assert.equal(resumen.descuento, 3000);
  assert.equal(resumen.total, 27000);
  assert.match(resumen.texto, /10% sugerido/);
});

test("el nombre no repite productos y se acota", () => {
  const nombre = nombrePropuestoCombo([
    { producto: reposera, cantidad: 1 },
    { producto: mate, cantidad: 1 },
    { producto: reposera, cantidad: 2 },
  ]);
  assert.equal(nombre, "Combo: Reposera + Mate");
  assert.ok(nombre.length <= 120);
});

test("el texto de propuesta aclara que no es una venta", () => {
  const texto = textoPropuestaCombo([
    { producto: reposera, cantidad: 1 },
    { producto: mate, cantidad: 1 },
  ]);
  assert.match(texto, /Propuesta de combo/);
  assert.match(texto, /no cobra/);
  assert.match(texto, /dueña revisa/);
});

test("validarBorradorCombo exige 2 productos distintos y stock suficiente", () => {
  const items = [
    { producto: reposera, cantidad: 1 },
    { producto: mate, cantidad: 2 },
  ];

  const ok = validarBorradorCombo({
    items,
    productos: [reposera, mate, ojotas],
    descuentoPct: 15,
    imagenUrl: "https://cdn.test/combo.jpg",
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.descuentoPct, 15);
  assert.equal(ok.imagenUrl, "https://cdn.test/combo.jpg");
  assert.equal(ok.subtotal, 30000);

  const unico = validarBorradorCombo({
    items: [{ producto: reposera, cantidad: 1 }],
    productos: [reposera],
  });
  assert.equal(unico.ok, false);
  assert.match(unico.error ?? "", /2 productos/);

  const sinStock = validarBorradorCombo({
    items: [
      { producto: reposera, cantidad: 1 },
      { producto: mate, cantidad: 10 },
    ],
    productos: [reposera, mate],
  });
  assert.equal(sinStock.ok, false);
  assert.match(sinStock.error ?? "", /stock/);
});

test("el descuento se normaliza a 0..50", () => {
  const items = [
    { producto: reposera, cantidad: 1 },
    { producto: mate, cantidad: 1 },
  ];
  assert.equal(
    validarBorradorCombo({ items, productos: [reposera, mate], descuentoPct: 80 })
      .descuentoPct,
    50,
  );
  assert.equal(
    validarBorradorCombo({ items, productos: [reposera, mate], descuentoPct: -5 })
      .descuentoPct,
    0,
  );
});
