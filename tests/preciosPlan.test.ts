import { test } from "node:test";
import assert from "node:assert/strict";

import {
  PRECIO_MAXIMO_PLAN_ARS,
  PRECIO_MINIMO_PLAN_ARS,
  arsDesdeUsd,
  cotizacionConvertible,
  desfaseDelPlan,
  equivalenciasDeUsd,
  precioPeriodoDesdeUsd,
  usdDesdeArs,
  usdNominalDesdeArs,
  validarPrecioPlanArs,
} from "../src/lib/preciosPlan.ts";
import { MONEDAS } from "../src/lib/monedas.ts";
import {
  ARS_POR_USD_REFERENCIA,
  TOLERANCIA_PISO_ARS,
} from "../src/lib/planesComerciales.ts";

const BLUE = 1_500;

test("arsDesdeUsd redondea a peso con el blue recibido", () => {
  assert.equal(arsDesdeUsd(50, { arsPorUsd: BLUE }), 75_000);
  assert.equal(arsDesdeUsd(20, { arsPorUsd: BLUE }), 30_000);
  // 33,33 USD × 1.500 = 49.995
  assert.equal(arsDesdeUsd(33.33, { arsPorUsd: BLUE }), 49_995);
  // Valores inválidos no rompen: usan el fallback de referencia.
  assert.equal(arsDesdeUsd(Number.NaN, { arsPorUsd: BLUE }), 0);
  assert.equal(arsDesdeUsd(1, { arsPorUsd: 0 }), ARS_POR_USD_REFERENCIA);
});

test("usdDesdeArs es la inversa y no redondea", () => {
  assert.equal(usdDesdeArs(75_000, { arsPorUsd: BLUE }), 50);
  assert.equal(usdDesdeArs(20_000, { arsPorUsd: BLUE }), 20_000 / 1_500);
  // Ida y vuelta con redondeo de un peso.
  const ida = arsDesdeUsd(usdDesdeArs(49_999, { arsPorUsd: BLUE }), {
    arsPorUsd: BLUE,
  });
  assert.ok(Math.abs(ida - 49_999) <= 1);
});

test("usdNominalDesdeArs usa la referencia fija de $1.000", () => {
  assert.equal(usdNominalDesdeArs(50_000), 50);
  assert.equal(usdNominalDesdeArs(20_000), 20);
  assert.equal(usdNominalDesdeArs(0), 0);
});

test("equivalenciasDeUsd devuelve las 8 monedas y ARS usa el blue", () => {
  const equivalencias = equivalenciasDeUsd(20, { arsPorUsd: BLUE });
  assert.equal(Object.keys(equivalencias).length, MONEDAS.length);
  assert.equal(equivalencias.ARS, 30_000);
  assert.equal(equivalencias.USD, 20);
  assert.equal(equivalencias.MXN, 370); // 20 × 18,5
  assert.equal(equivalencias.BRL, 108); // 20 × 5,4

  // Las tasas automáticas pisan a las constantes.
  const conTasas = equivalenciasDeUsd(10, {
    arsPorUsd: BLUE,
    unidadesPorUsd: { MXN: 20 },
  });
  assert.equal(conTasas.MXN, 200);
});

test("cotizacionConvertible rechaza fallback y valores inválidos", () => {
  assert.equal(cotizacionConvertible({ stale: false, arsPorUsd: BLUE }), true);
  assert.equal(cotizacionConvertible({ stale: true, arsPorUsd: BLUE }), false);
  assert.equal(cotizacionConvertible({ stale: false, arsPorUsd: 0 }), false);
  assert.equal(cotizacionConvertible(null), false);
});

test("precioPeriodoDesdeUsd aplica meses y descuento antes de convertir", () => {
  // USD 50/mes, 3 meses, 10% off → 135 USD → 202.500 ARS
  assert.equal(precioPeriodoDesdeUsd(50, 3, 10, { arsPorUsd: BLUE }), 202_500);
  // Sin descuento: 50 × 1 × 1.500
  assert.equal(precioPeriodoDesdeUsd(50, 1, 0, { arsPorUsd: BLUE }), 75_000);
  // El descuento se acota a 0..95 (no deja precios negativos).
  assert.equal(precioPeriodoDesdeUsd(50, 1, 200, { arsPorUsd: BLUE }), 3_750);
});

test("desfaseDelPlan detecta planes por debajo del tarifario", () => {
  // Plan guardado en ARS 20.000 (nominal USD 20) con blue 1.500:
  // el USD real es 13,33 y el tarifario pide 20 → está vencido.
  const vencido = desfaseDelPlan(20_000, 20, { arsPorUsd: BLUE });
  assert.ok(Math.abs(vencido.usdReal - 13.3333) < 0.01);
  assert.equal(vencido.arsSugerido, 30_000);
  assert.equal(vencido.vencido, true);
  assert.ok(vencido.deltaPct < 0);

  // Un plan al blue (30.000) está al día.
  const alDia = desfaseDelPlan(30_000, 20, { arsPorUsd: BLUE });
  assert.equal(alDia.vencido, false);
  assert.equal(Math.round(alDia.deltaPct), 0);

  // Tolerancia: 5% por debajo todavía se considera al día.
  const tolerado = desfaseDelPlan(28_600, 20, { arsPorUsd: BLUE });
  assert.equal(tolerado.vencido, false);
  assert.equal(tolerado.arsSugerido, 30_000);
  assert.ok(TOLERANCIA_PISO_ARS > 0.05);
});

test("validarPrecioPlanArs permite 0 solo con permiso de Freemium", () => {
  assert.equal(validarPrecioPlanArs(50_000), null);
  assert.equal(validarPrecioPlanArs(PRECIO_MINIMO_PLAN_ARS), null);
  assert.equal(validarPrecioPlanArs(PRECIO_MAXIMO_PLAN_ARS), null);
  assert.equal(validarPrecioPlanArs(0, true), null);

  assert.match(String(validarPrecioPlanArs(0)), /Freemium/);
  assert.match(String(validarPrecioPlanArs(-1)), /mayor o igual/);
  assert.match(String(validarPrecioPlanArs(999)), /mínimo/);
  assert.match(String(validarPrecioPlanArs(5_000_001)), /máximo/);
  assert.match(String(validarPrecioPlanArs(Number.NaN)), /mayor o igual/);
});

test("cotizacionConvertible distingue simulación/fallback", () => {
  // La simulación llega con stale=false, pero el guardado la bloquea aparte.
  assert.equal(cotizacionConvertible({ stale: false, arsPorUsd: 1_800 }), true);
  assert.equal(cotizacionConvertible({ stale: true, arsPorUsd: 1_800 }), false);
  assert.equal(cotizacionConvertible({ stale: false, arsPorUsd: -1 }), false);
});
