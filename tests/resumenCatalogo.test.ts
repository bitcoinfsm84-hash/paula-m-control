import { test } from "node:test";
import assert from "node:assert/strict";

import { textoResumenCatalogo } from "../src/components/productos/resumenCatalogo.ts";

/**
 * Fase 46 — subtítulo del encabezado de `/productos`.
 *
 * Regla de negocio: la valuación del inventario a precio de venta sólo la ve
 * la dueña. El conteo de productos se mantiene para todos los roles.
 */

test("la dueña ve el conteo y la valuación a precio de venta", () => {
  const texto = textoResumenCatalogo({
    cantidad: 201,
    valorVenta: 92971604,
    esAdmin: true,
  });

  assert.match(texto, /^201 productos · \$/);
  assert.match(texto, /92\.971\.604/);
  assert.match(texto, /a precio de venta$/);
});

test("sin rol de dueña el subtítulo no incluye el monto", () => {
  const texto = textoResumenCatalogo({
    cantidad: 201,
    valorVenta: 92971604,
    esAdmin: false,
  });

  assert.equal(texto, "201 productos");
  // Aunque el valor venga cargado, no se filtra.
  assert.doesNotMatch(texto, /\$/);
  assert.doesNotMatch(texto, /precio de venta/);
  assert.doesNotMatch(texto, /92\.971\.604/);
});

test("singular y plural", () => {
  assert.match(
    textoResumenCatalogo({ cantidad: 1, valorVenta: 1000, esAdmin: true }),
    /^1 producto · /,
  );
  assert.equal(
    textoResumenCatalogo({ cantidad: 1, valorVenta: 1000, esAdmin: false }),
    "1 producto",
  );
  assert.match(
    textoResumenCatalogo({ cantidad: 0, valorVenta: 0, esAdmin: false }),
    /^0 productos$/,
  );
  assert.match(
    textoResumenCatalogo({ cantidad: 2, valorVenta: 0, esAdmin: false }),
    /^2 productos$/,
  );
});

test("la dueña ve la valuación aunque sea cero", () => {
  const texto = textoResumenCatalogo({
    cantidad: 3,
    valorVenta: 0,
    esAdmin: true,
  });
  assert.match(texto, /a precio de venta$/);
  assert.match(texto, /\$ 0/);
});

test("valores inválidos no rompen el texto", () => {
  // NaN y negativos se sanean a 0.
  assert.equal(
    textoResumenCatalogo({ cantidad: Number.NaN, valorVenta: 5000, esAdmin: false }),
    "0 productos",
  );
  assert.equal(
    textoResumenCatalogo({ cantidad: -4, valorVenta: 5000, esAdmin: false }),
    "0 productos",
  );
  assert.match(
    textoResumenCatalogo({
      cantidad: Number.NaN,
      valorVenta: Number.NaN,
      esAdmin: true,
    }),
    /^0 productos · \$ 0 a precio de venta$/,
  );
  assert.match(
    textoResumenCatalogo({ cantidad: 1.9, valorVenta: -10, esAdmin: true }),
    /^1 producto · \$ 0 a precio de venta$/,
  );
});
