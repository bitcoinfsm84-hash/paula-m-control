import { test } from "node:test";
import assert from "node:assert/strict";

import { parsearMetricasSaas } from "../src/lib/metricasNube.ts";

/**
 * Parser puro de las métricas SaaS (Fase 12).
 *
 * No toca la red: la RPC se mockea a nivel de parser. Cubre el contrato completo,
 * respuestas con faltantes/vacías, filas en array, jsonb como string, camelCase
 * y datos basura.
 */

const COMPLETA = {
  mrr_usd: 123.45,
  negocios_total: 10,
  negocios_activos: 6,
  negocios_trial: 3,
  negocios_vencidos: 1,
  founders_total: 2,
  founders_activos: 2,
  ventas_total: 1234,
  clientes_total: 456,
  productos_total: 200,
  planes: [
    { nombre: "Emprendedor", precio_usd: 19, negocios: 4, mrr_usd: 76 },
    { nombre: "Pro", precio_usd: 39, negocios: 1, mrr_usd: 39 },
  ],
};

const VACIA = {
  mrrUsd: 0,
  negociosTotal: 0,
  negociosActivos: 0,
  negociosTrial: 0,
  negociosVencidos: 0,
  foundersTotal: 0,
  foundersActivos: 0,
  ventasTotal: 0,
  clientesTotal: 0,
  productosTotal: 0,
  planes: [],
};

test("parsea el JSON completo del contrato en snake_case", () => {
  assert.deepEqual(parsearMetricasSaas(COMPLETA), {
    mrrUsd: 123.45,
    negociosTotal: 10,
    negociosActivos: 6,
    negociosTrial: 3,
    negociosVencidos: 1,
    foundersTotal: 2,
    foundersActivos: 2,
    ventasTotal: 1234,
    clientesTotal: 456,
    productosTotal: 200,
    planes: [
      { nombre: "Emprendedor", precioUsd: 19, negocios: 4, mrrUsd: 76 },
      { nombre: "Pro", precioUsd: 39, negocios: 1, mrrUsd: 39 },
    ],
  });
});

test("los faltantes quedan en cero y planes vacío", () => {
  assert.deepEqual(parsearMetricasSaas({}), VACIA);
  assert.deepEqual(
    parsearMetricasSaas({ mrr_usd: 10, planes: [] }),
    { ...VACIA, mrrUsd: 10 },
  );
  // `planes` que no es array no rompe el parser.
  assert.deepEqual(
    parsearMetricasSaas({ negocios_total: 2, planes: "nada" }),
    { ...VACIA, negociosTotal: 2 },
  );
});

test("acepta una fila devuelta como array", () => {
  assert.deepEqual(parsearMetricasSaas([COMPLETA]), parsearMetricasSaas(COMPLETA));
  assert.deepEqual(parsearMetricasSaas([]), null);
});

test("acepta jsonb serializado como string", () => {
  assert.deepEqual(
    parsearMetricasSaas(JSON.stringify(COMPLETA)),
    parsearMetricasSaas(COMPLETA),
  );
});

test("tolera la respuesta envuelta en metricas y camelCase", () => {
  assert.deepEqual(
    parsearMetricasSaas({ ok: true, metricas: COMPLETA }),
    parsearMetricasSaas(COMPLETA),
  );

  assert.deepEqual(
    parsearMetricasSaas({
      mrrUsd: 5,
      negociosTotal: 1,
      negociosActivos: 1,
      negociosTrial: 0,
      negociosVencidos: 0,
      ventasTotal: 9,
      clientesTotal: 2,
      productosTotal: 3,
      planes: [{ nombre: "Básico", precioUsd: 5, negocios: 1, mrrUsd: 5 }],
    }),
    {
      mrrUsd: 5,
      negociosTotal: 1,
      negociosActivos: 1,
      negociosTrial: 0,
      negociosVencidos: 0,
      foundersTotal: 0,
      foundersActivos: 0,
      ventasTotal: 9,
      clientesTotal: 2,
      productosTotal: 3,
      planes: [{ nombre: "Básico", precioUsd: 5, negocios: 1, mrrUsd: 5 }],
    },
  );
});

test("mapea los contadores de Founders (Fase A) y los sanea", () => {
  const metricas = parsearMetricasSaas({
    founders_total: "3",
    founders_activos: 2.9,
  });
  assert.ok(metricas);
  assert.equal(metricas.foundersTotal, 3);
  assert.equal(metricas.foundersActivos, 2);

  const vacio = parsearMetricasSaas({});
  assert.equal(vacio?.foundersTotal, 0);
  assert.equal(vacio?.foundersActivos, 0);
});

test("sanea números raros, negativos y filas de plan incompletas", () => {
  const metricas = parsearMetricasSaas({
    mrr_usd: "-3",
    negocios_total: "7",
    negocios_activos: 2.9,
    negocios_trial: Number.NaN,
    negocios_vencidos: Infinity,
    ventas_total: null,
    clientes_total: "muchos",
    productos_total: 3,
    planes: [
      { nombre: "", precio_usd: "10", negocios: "2", mrr_usd: "20" },
      { precio_usd: 5 },
      null,
      "basura",
    ],
  });

  assert.ok(metricas);
  assert.equal(metricas.mrrUsd, 0);
  assert.equal(metricas.negociosTotal, 7);
  assert.equal(metricas.negociosActivos, 2);
  assert.equal(metricas.negociosTrial, 0);
  assert.equal(metricas.negociosVencidos, 0);
  assert.equal(metricas.ventasTotal, 0);
  assert.equal(metricas.clientesTotal, 0);
  assert.equal(metricas.productosTotal, 3);
  assert.deepEqual(metricas.planes, [
    { nombre: "Plan", precioUsd: 10, negocios: 2, mrrUsd: 20 },
    { nombre: "Plan", precioUsd: 5, negocios: 0, mrrUsd: 0 },
  ]);
});

test("entradas basura devuelven null sin lanzar", () => {
  for (const valor of [null, undefined, "", "no-json", 42, true]) {
    assert.equal(parsearMetricasSaas(valor), null, String(valor));
  }
});
