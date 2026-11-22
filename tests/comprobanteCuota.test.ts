import { test } from "node:test";
import assert from "node:assert/strict";

import { resumenComprobantePago } from "../src/lib/estadoCuenta.ts";

test("una cuota intermedia saldada muestra el saldo de la venta y las restantes", () => {
  const resumen = resumenComprobantePago({
    saldoCuotaRestante: 0,
    saldoVentaTotal: 6000,
    numeroCuota: 1,
    totalCuotas: 4,
    cuotas: [
      { numero: 1, monto: 2000, fecha_vencimiento: "2026-11-01", pagada: true },
      { numero: 2, monto: 2000, fecha_vencimiento: "2026-12-01" },
      { numero: 3, monto: 2000, fecha_vencimiento: "2027-01-01" },
      { numero: 4, monto: 2000, fecha_vencimiento: "2027-02-01" },
    ],
  });

  assert.equal(resumen.cuotaSaldada, true);
  assert.equal(resumen.cuotasRestantes, 3);
  assert.equal(resumen.saldoVenta, 6000);
  assert.match(resumen.textoCuota, /saldada/);
  assert.match(resumen.textoSaldo, /restan 3 cuotas/);
  assert.doesNotMatch(resumen.textoSaldo, /SIN SALDO/);
});

test("la última cuota saldada indica venta saldada", () => {
  const resumen = resumenComprobantePago({
    saldoCuotaRestante: 0,
    saldoVentaTotal: 0,
    numeroCuota: 4,
    totalCuotas: 4,
  });
  assert.equal(resumen.textoSaldo, "Venta saldada");
  assert.equal(resumen.cuotasRestantes, 0);
});

test("un pago parcial de la cuota no se confunde con cuota saldada", () => {
  const resumen = resumenComprobantePago({
    saldoCuotaRestante: 500,
    saldoVentaTotal: 2500,
    numeroCuota: 2,
    totalCuotas: 4,
  });
  assert.equal(resumen.cuotaSaldada, false);
  assert.match(resumen.textoCuota, /parcial/);
  assert.match(resumen.textoSaldo, /Saldo de la venta/);
});
