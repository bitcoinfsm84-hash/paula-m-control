import { test } from "node:test";
import assert from "node:assert/strict";

import {
  aplicarPago,
  esPagoVigente,
  planificarPago,
  saldoCuota,
  sumaPagosVigentes,
  type CuotaParaPago,
} from "../src/lib/domain.ts";

function cuota(
  id: string,
  numero: number,
  monto: number,
  pagado = 0,
): CuotaParaPago {
  const saldo = monto - pagado;
  return {
    id,
    numero_cuota: numero,
    monto,
    monto_pagado: pagado,
    estado: saldo <= 0.01 ? "pagada" : "pendiente",
  };
}

test("pago exacto salda la cuota y no deja sobrante", () => {
  const plan = planificarPago([cuota("c1", 1, 10000)], 10000);

  assert.equal(plan.ok, true);
  assert.equal(plan.aplicadoTotal, 10000);
  assert.equal(plan.restante, 0);
  assert.equal(plan.aplicaciones.length, 1);
  assert.equal(plan.aplicaciones[0].estado, "pagada");
  assert.equal(plan.aplicaciones[0].saldoRestante, 0);
});

test("pago parcial deja la cuota pendiente y el saldo correcto", () => {
  const plan = planificarPago([cuota("c1", 1, 10000)], 4000);

  assert.equal(plan.ok, true);
  assert.equal(plan.aplicadoTotal, 4000);
  assert.equal(plan.aplicaciones[0].estado, "pendiente");
  assert.equal(plan.aplicaciones[0].saldoRestante, 6000);
});

test("el excedente se imputa a la cuota siguiente", () => {
  const plan = planificarPago(
    [cuota("c1", 1, 10000), cuota("c2", 2, 10000)],
    13000,
  );

  assert.equal(plan.ok, true);
  assert.equal(plan.aplicadoTotal, 13000);
  assert.equal(plan.restante, 0);
  assert.equal(plan.aplicaciones.length, 2);
  assert.equal(plan.aplicaciones[0].aplicado, 10000);
  assert.equal(plan.aplicaciones[0].estado, "pagada");
  assert.equal(plan.aplicaciones[1].aplicado, 3000);
  assert.equal(plan.aplicaciones[1].estado, "pendiente");
});

test("nunca se imputa más que el total adeudado: el sobrante vuelve", () => {
  const plan = planificarPago(
    [cuota("c1", 1, 10000), cuota("c2", 2, 5000)],
    20000,
  );

  assert.equal(plan.ok, true);
  assert.equal(plan.aplicadoTotal, 15000);
  assert.equal(plan.restante, 5000);
  // La invariante de caja: la suma de pagos es igual a lo que se debía.
  assert.equal(
    plan.aplicaciones.reduce((suma, a) => suma + a.aplicado, 0),
    15000,
  );
});

test("un pago mayor al saldo de una sola cuota no infla el aplicado", () => {
  const plan = planificarPago([cuota("c1", 1, 5000)], 10000);

  assert.equal(plan.ok, true);
  assert.equal(plan.aplicadoTotal, 5000);
  assert.equal(plan.restante, 5000);
});

test("monto cero o negativo se rechaza", () => {
  for (const monto of [0, -100, Number.NaN, Number.POSITIVE_INFINITY]) {
    const plan = planificarPago([cuota("c1", 1, 10000)], monto);
    assert.equal(plan.ok, false, `monto ${monto} debería rechazarse`);
    assert.ok(plan.error);
  }
});

test("una venta sin saldo no acepta pagos", () => {
  const plan = planificarPago([cuota("c1", 1, 10000, 10000)], 5000);

  assert.equal(plan.ok, false);
  assert.match(plan.error ?? "", /saldo/i);
});

test("las cuotas ya pagadas se saltean", () => {
  const plan = planificarPago(
    [cuota("c1", 1, 10000, 10000), cuota("c2", 2, 8000)],
    3000,
  );

  assert.equal(plan.ok, true);
  assert.equal(plan.aplicaciones.length, 1);
  assert.equal(plan.aplicaciones[0].cuotaId, "c2");
  assert.equal(plan.aplicadoTotal, 3000);
});

test("los centavos no generan saldos fantasma", () => {
  const plan = planificarPago([cuota("c1", 1, 100.1, 100)], 0.1);

  assert.equal(plan.ok, true);
  assert.equal(plan.aplicadoTotal, 0.1);
  assert.equal(plan.restante, 0);
  assert.equal(plan.aplicaciones[0].estado, "pagada");
});

test("aplicarPago rechaza sobrepago y montos inválidos", () => {
  const original = { monto: 1000, monto_pagado: 0, estado: "pendiente" as const };

  assert.equal(aplicarPago(original, 1500).ok, false);
  assert.equal(aplicarPago(original, 0).ok, false);
  assert.equal(aplicarPago(original, -10).ok, false);

  const parcial = aplicarPago(original, 500);
  assert.equal(parcial.ok, true);
  assert.equal(parcial.nuevoMontoPagado, 500);
  assert.equal(parcial.estado, "pendiente");
  assert.equal(parcial.saldoRestante, 500);
});

test("saldoCuota nunca baja de cero", () => {
  assert.equal(saldoCuota({ monto: 1000, monto_pagado: 1500 }), 0);
  assert.equal(saldoCuota({ monto: 1000, monto_pagado: 400 }), 600);
});

test("un pago anulado no cuenta en los totales", () => {
  const pagos = [
    { monto: 1000 },
    { monto: 500, anulado_en: "2026-01-01T00:00:00.000Z" },
    { monto: 250, anulado_en: null },
  ];

  assert.equal(esPagoVigente(pagos[0]), true);
  assert.equal(esPagoVigente(pagos[1]), false);
  assert.equal(esPagoVigente(pagos[2]), true);

  // 1000 + 250: el anulado queda afuera.
  assert.equal(sumaPagosVigentes(pagos), 1250);
});

test("si todos los pagos están anulados, el total es cero", () => {
  const pagos = [
    { monto: 800, anulado_en: "2026-02-01T00:00:00.000Z" },
    { monto: 200, anulado_en: "2026-02-02T00:00:00.000Z" },
  ];

  assert.equal(sumaPagosVigentes(pagos), 0);
});
