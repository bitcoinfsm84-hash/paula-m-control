import { test } from "node:test";
import assert from "node:assert/strict";

import {
  PLANES_COMERCIALES,
  type PlanComercial,
} from "../src/lib/planesComerciales.ts";
import { planConTramo, precioMensualPro } from "../src/lib/planProLanding.ts";
import { precioLanding } from "../src/lib/precioLanding.ts";
import type { ContadorPro } from "../src/lib/contadorPro.ts";

/**
 * El Plan Pro de la landing usa el precio del tramo del contador, sin tocar
 * `planesComerciales` ni `precioLanding`.
 */

function planPro(): PlanComercial {
  const plan = PLANES_COMERCIALES.find((item) => item.id === "pro");
  assert.ok(plan, "falta el plan Pro en el tarifario");
  if (!plan) throw new Error("sin plan Pro");
  return plan;
}

function contador(precioArs: number): ContadorPro {
  return {
    cuposAsignados: 27,
    siguienteCupo: 28,
    tramo: 2,
    tramoEtiqueta: "Crecimiento 21–40",
    topeTramo: 40,
    precioArs,
    altas7d: 2,
    altasTotal: 27,
  };
}

test("clona el plan Pro con el precio del tramo y recalcula períodos", () => {
  const original = planPro();
  const conTramo = planConTramo(original, 15000);

  assert.equal(conTramo.precioArs, 15000);
  assert.equal(conTramo.precioBaseUsd, null);
  assert.equal(conTramo.nombre, original.nombre);
  assert.equal(conTramo.limiteProductos, original.limiteProductos);
  assert.equal(conTramo.periodos.length, original.periodos.length);

  const p90 = conTramo.periodos.find((periodo) => periodo.dias === 90);
  assert.equal(p90?.precioArs, 42750);
});

test("precioLanding toma el tramo y conserva el descuento por plazo", () => {
  const landing = precioLanding({
    plan: planConTramo(planPro(), 15000),
    duracion: 90,
    moneda: "ARS",
    cotizacion: { arsPorUsd: 1000 },
  });

  assert.equal(landing.arsPeriodo, 42750);
  assert.equal(landing.arsPorMes, 14250);
  assert.equal(landing.descuento, 0.05);
  assert.match(landing.principal, /42\.750/);
});

test("sin contador o con precio inválido cae al precio de lista", () => {
  const original = planPro();

  assert.equal(precioMensualPro(null, original), original.precioArs);
  assert.equal(precioMensualPro(contador(0), original), original.precioArs);
  assert.equal(precioMensualPro(contador(20000), original), 20000);

  const fallback = planConTramo(original, 0);
  assert.equal(fallback.precioArs, original.precioArs);
  assert.equal(fallback.precioBaseUsd, null);
});
