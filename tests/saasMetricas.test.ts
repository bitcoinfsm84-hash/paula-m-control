import { test } from "node:test";
import assert from "node:assert/strict";

import { calcularUnitEconomics } from "../src/lib/saasMetricas.ts";
import { formatRelativeShort } from "../src/lib/actividadFormato.ts";

test("unit economics calcula ARR, churn y LTV/CAC", () => {
  const unit = calcularUnitEconomics({
    mrrUsd: 1000,
    activos: 10,
    vencidos: 2,
    total: 20,
    cacUsd: 20,
  });

  assert.equal(unit.arrUsd, 12000);
  assert.equal(unit.churnPct, 10);
  assert.equal(unit.ticketPromedioUsd, 100);
  assert.equal(unit.mesesRetencion, 10);
  assert.equal(unit.ltvUsd, 1000);
  assert.equal(unit.ltvCac, 50);
  assert.equal(unit.saludChurn, "warning");
  assert.equal(unit.saludLtv, "positive");
});

test("sin CAC el LTV/CAC queda pendiente", () => {
  const unit = calcularUnitEconomics({
    mrrUsd: 0,
    activos: 0,
    vencidos: 0,
    total: 0,
    cacUsd: 0,
  });

  assert.equal(unit.churnPct, 0);
  assert.equal(unit.ltvCac, null);
  assert.equal(unit.saludLtv, "neutral");
});

test("el feed usa tiempos cortos y fechas", () => {
  const ahora = new Date("2026-11-15T12:00:00Z");
  assert.equal(
    formatRelativeShort("2026-11-15T11:59:40Z", ahora),
    "hace instantes",
  );
  assert.equal(
    formatRelativeShort("2026-11-15T11:55:00Z", ahora),
    "hace 5 min",
  );
});
