import { test } from "node:test";
import assert from "node:assert/strict";

import {
  cuotasPendientes,
  esCuotaParcial,
  saldoDeCuota,
  totalSaldoPendiente,
  type CuotaEstadoCuenta,
} from "../src/lib/estadoCuenta.ts";

function cuota(
  numero: number,
  monto: number,
  extra: Partial<CuotaEstadoCuenta> = {},
): CuotaEstadoCuenta {
  return {
    numero,
    monto,
    fecha_vencimiento: `2026-01-${String(numero).padStart(2, "0")}`,
    ...extra,
  };
}

test("estado de cuenta: total real de $3.750, no el total original de $15.000", () => {
  const cuotas: CuotaEstadoCuenta[] = [
    cuota(1, 2500, { pagada: true }),
    cuota(2, 2500, { pagada: true }),
    cuota(3, 2500, { pagada: true }),
    cuota(4, 2500, { pagada: true }),
    cuota(5, 2500, { pagado: 1250, estado: "parcial" }),
    cuota(6, 2500),
  ];

  const pendientes = cuotasPendientes(cuotas);

  assert.equal(pendientes.length, 2, "solo quedan la parcial y la pendiente");
  assert.deepEqual(
    pendientes.map((c) => c.saldo),
    [1250, 2500],
  );
  assert.equal(totalSaldoPendiente(cuotas, 15000), 3750);
});

test("las cuotas pagadas no se listan aunque no tengan el flag pagada", () => {
  const cuotas = [
    cuota(1, 1000, { estado: "pagada" }),
    cuota(2, 1000, { saldo: 0 }),
    cuota(3, 1000, { saldo: 400 }),
  ];

  const pendientes = cuotasPendientes(cuotas);
  assert.equal(pendientes.length, 1);
  assert.equal(pendientes[0]?.numero, 3);
  assert.equal(totalSaldoPendiente(cuotas), 400);
});

test("el saldo explícito manda sobre monto - pagado", () => {
  assert.equal(saldoDeCuota(cuota(1, 1000, { saldo: 300, pagado: 100 })), 300);
  assert.equal(saldoDeCuota(cuota(1, 1000, { pagado: 250 })), 750);
});

test("sin cuotas usa el saldo de respaldo; con todas pagadas da 0", () => {
  assert.equal(totalSaldoPendiente(undefined, 3750), 3750);
  assert.equal(totalSaldoPendiente([], 3750), 3750);
  assert.equal(
    totalSaldoPendiente([cuota(1, 2500, { pagada: true })], 3750),
    0,
  );
});

test("detecta cuotas parciales para mostrarlas como tales", () => {
  assert.equal(esCuotaParcial(cuota(1, 2500, { pagado: 1250 })), true);
  assert.equal(esCuotaParcial(cuota(1, 2500)), false);
  assert.equal(esCuotaParcial(cuota(1, 2500, { pagada: true })), false);
});

test("redondea centavos sin arrastrar errores de coma flotante", () => {
  const cuotas = [
    cuota(1, 0.1, { saldo: 0.1 }),
    cuota(2, 0.2, { saldo: 0.2 }),
  ];
  assert.equal(totalSaldoPendiente(cuotas), 0.3);
});
