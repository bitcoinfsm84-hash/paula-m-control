import { test } from "node:test";
import assert from "node:assert/strict";

import { planParaVenta, precioParaVenta } from "../src/lib/catalogo.ts";

/**
 * Fase 51 — E5: puente catálogo → Nueva venta.
 *
 * La venta tiene que entrar con el precio que la clienta vio (oferta) y poder
 * aplicar el plan `N x $M` del producto (ej. 3 cuotas de $10.000).
 */

const BASE = {
  precio_venta: 1000,
  precio_oferta: null,
  precio_cuotas: null,
  cantidad_cuotas: null,
};

test("precioParaVenta usa la oferta vigente", () => {
  assert.equal(
    precioParaVenta({ ...BASE, precio_oferta: 800 }),
    800,
  );
  // Oferta igual o mayor al contado no es oferta.
  assert.equal(precioParaVenta({ ...BASE, precio_oferta: 1000 }), 1000);
  assert.equal(precioParaVenta({ ...BASE, precio_oferta: 1200 }), 1000);
  // Sin oferta.
  assert.equal(precioParaVenta(BASE), 1000);
  // Valores inválidos no rompen.
  assert.equal(
    precioParaVenta({ ...BASE, precio_venta: Number.NaN }),
    0,
  );
});

test("planParaVenta devuelve N, total y resumen", () => {
  const plan = planParaVenta({
    precio_venta: 25000,
    precio_oferta: null,
    precio_cuotas: 30000,
    cantidad_cuotas: 3,
  });

  assert.ok(plan);
  assert.equal(plan.cantidad, 3);
  assert.equal(plan.total, 30000);
  assert.equal(plan.valorCuota, 10000);
  // `formatMoney` usa espacio fino/no separable después del `$`.
  assert.match(plan.resumen, /^3 x \$[\s\u00a0]10\.000$/);
});

test("planParaVenta exige cantidad y total", () => {
  // Sin plan.
  assert.equal(planParaVenta(BASE), null);
  // Total sin N (fila legada): no es un plan aplicable.
  assert.equal(
    planParaVenta({ ...BASE, precio_cuotas: 30000, cantidad_cuotas: null }),
    null,
  );
  // N sin total.
  assert.equal(
    planParaVenta({ ...BASE, precio_cuotas: null, cantidad_cuotas: 3 }),
    null,
  );
  // Total en cero.
  assert.equal(
    planParaVenta({ ...BASE, precio_cuotas: 0, cantidad_cuotas: 3 }),
    null,
  );
  // N inválida.
  assert.equal(
    planParaVenta({ ...BASE, precio_cuotas: 30000, cantidad_cuotas: 2.5 }),
    null,
  );
});

test("el plan convive con la oferta: precio de venta y cuotas son independientes", () => {
  const producto = {
    precio_venta: 25000,
    precio_oferta: 22000,
    precio_cuotas: 30000,
    cantidad_cuotas: 3,
  };

  assert.equal(precioParaVenta(producto), 22000);
  const plan = planParaVenta(producto);
  assert.equal(plan?.total, 30000);
  assert.equal(plan?.cantidad, 3);
});
