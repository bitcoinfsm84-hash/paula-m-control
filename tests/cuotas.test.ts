import { test } from "node:test";
import assert from "node:assert/strict";

import { calcularPlanCuotas, describirVencimientos } from "../src/lib/cuotasCalculator.ts";

function sumaMontos(montos: number[]): number {
  return montos.reduce((total, monto) => total + monto, 0);
}

test("reparto exacto: el residuo no se pierde ni se concentra en la primera cuota", () => {
  const plan = calcularPlanCuotas({
    total: 100000,
    cantidadCuotas: 3,
    frecuencia: "semanal",
    fechaInicio: new Date(2026, 10, 11),
  });

  const montos = plan.map((cuota) => cuota.monto);
  assert.deepEqual(montos, [33334, 33333, 33333]);
  assert.equal(sumaMontos(montos), 100000);
});

test("reparto exacto: sobrante de a una unidad por cuota", () => {
  const plan = calcularPlanCuotas({
    total: 10000,
    cantidadCuotas: 3,
    frecuencia: "semanal",
    fechaInicio: new Date(2026, 10, 11),
  });

  const montos = plan.map((cuota) => cuota.monto);
  assert.deepEqual(montos, [3334, 3333, 3333]);
  assert.equal(sumaMontos(montos), 10000);
});

test("reparto exacto: 1000 en 7 cuotas (seis de 143 y una de 142)", () => {
  const plan = calcularPlanCuotas({
    total: 1000,
    cantidadCuotas: 7,
    frecuencia: "diario",
    fechaInicio: new Date(2026, 10, 11),
    saltarDomingos: false,
  });

  const montos = plan.map((cuota) => cuota.monto);
  assert.equal(sumaMontos(montos), 1000);
  assert.equal(montos.filter((monto) => monto === 143).length, 6);
  assert.equal(montos.filter((monto) => monto === 142).length, 1);
  assert.equal(Math.max(...montos), 143);
  assert.ok(montos.every((monto) => Number.isInteger(monto)));
});

test("reparto exacto con centavos en el total", () => {
  const plan = calcularPlanCuotas({
    total: 100.05,
    cantidadCuotas: 2,
    frecuencia: "semanal",
    fechaInicio: new Date(2026, 10, 11),
  });

  const montos = plan.map((cuota) => cuota.monto);
  assert.deepEqual(montos, [50.03, 50.02]);
  assert.ok(Math.abs(sumaMontos(montos) - 100.05) < 1e-9);
});

test("fechas semanales en hora local (sin corrimiento por UTC)", () => {
  const plan = calcularPlanCuotas({
    total: 60000,
    cantidadCuotas: 4,
    frecuencia: "semanal",
    fechaInicio: "2026-11-11",
  });

  assert.deepEqual(
    plan.map((cuota) => cuota.fechaVencimiento),
    ["2026-11-18", "2026-11-25", "2026-12-02", "2026-12-09"],
  );
  assert.deepEqual(
    plan.map((cuota) => cuota.numeroCuota),
    [1, 2, 3, 4],
  );
});

test("fechas quincenales y mensuales con día clampeado al fin de mes", () => {
  const quincenal = calcularPlanCuotas({
    total: 90000,
    cantidadCuotas: 3,
    frecuencia: "quincenal",
    fechaInicio: "2026-11-11",
  });
  assert.deepEqual(
    quincenal.map((cuota) => cuota.fechaVencimiento),
    ["2026-11-26", "2026-12-11", "2026-12-26"],
  );

  const mensual = calcularPlanCuotas({
    total: 60000,
    cantidadCuotas: 3,
    frecuencia: "mensual",
    fechaInicio: "2026-01-31",
  });
  // 31 de enero + 1 mes = 28 de febrero (no se desborda a marzo).
  assert.deepEqual(
    mensual.map((cuota) => cuota.fechaVencimiento),
    ["2026-02-28", "2026-03-31", "2026-04-30"],
  );
});

test("saltar domingos: en planes diarios no repite ni saltea días", () => {
  // Viernes 13/11/2026: sábado 14, domingo 15 (pasa a lunes 16), martes 17.
  const plan = calcularPlanCuotas({
    total: 4000,
    cantidadCuotas: 4,
    frecuencia: "diario",
    fechaInicio: new Date(2026, 10, 13),
    saltarDomingos: true,
  });

  assert.deepEqual(
    plan.map((cuota) => cuota.fechaVencimiento),
    ["2026-11-14", "2026-11-16", "2026-11-17", "2026-11-18"],
  );
});

test("sin saltar domingos el plan diario mantiene el domingo", () => {
  const plan = calcularPlanCuotas({
    total: 4000,
    cantidadCuotas: 4,
    frecuencia: "diario",
    fechaInicio: new Date(2026, 10, 13),
    saltarDomingos: false,
  });

  assert.deepEqual(
    plan.map((cuota) => cuota.fechaVencimiento),
    ["2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17"],
  );
});

test("primera fecha explícita: la cuota 1 usa esa fecha y sigue el ritmo", () => {
  const plan = calcularPlanCuotas({
    total: 20000,
    cantidadCuotas: 2,
    frecuencia: "semanal",
    fechaInicio: "2026-11-11",
    primeraFecha: "2026-11-13",
  });

  assert.deepEqual(
    plan.map((cuota) => cuota.fechaVencimiento),
    ["2026-11-13", "2026-11-20"],
  );
});

test("primera fecha que cae en domingo se mueve al lunes", () => {
  // 15/11/2026 es domingo.
  const plan = calcularPlanCuotas({
    total: 20000,
    cantidadCuotas: 2,
    frecuencia: "semanal",
    fechaInicio: "2026-11-11",
    primeraFecha: "2026-11-15",
  });

  assert.deepEqual(
    plan.map((cuota) => cuota.fechaVencimiento),
    ["2026-11-16", "2026-11-23"],
  );
});

test("planes inválidos devuelven lista vacía", () => {
  assert.deepEqual(
    calcularPlanCuotas({
      total: 0,
      cantidadCuotas: 3,
      frecuencia: "semanal",
      fechaInicio: "2026-11-11",
    }),
    [],
  );
  assert.deepEqual(
    calcularPlanCuotas({
      total: 1000,
      cantidadCuotas: 0,
      frecuencia: "semanal",
      fechaInicio: "2026-11-11",
    }),
    [],
  );
});

test("describe los vencimientos semanales por día de la semana", () => {
  // 11/11/2026 es miércoles: las cuotas caen todos los miércoles.
  const plan = calcularPlanCuotas({
    total: 24000,
    cantidadCuotas: 4,
    frecuencia: "semanal",
    fechaInicio: "2026-11-11",
  });
  assert.equal(describirVencimientos(plan, "semanal"), "todos los miércoles");
});

test("describe los vencimientos diarios según saltarDomingos", () => {
  const plan = calcularPlanCuotas({
    total: 5000,
    cantidadCuotas: 6,
    frecuencia: "diario",
    fechaInicio: "2026-11-11",
    saltarDomingos: true,
  });
  assert.equal(
    describirVencimientos(plan, "diario", { saltarDomingos: true }),
    "de lunes a sábado",
  );
  assert.equal(
    describirVencimientos(plan, "diario", { saltarDomingos: false }),
    "todos los días",
  );
});

test("describe los vencimientos mensuales por día del mes", () => {
  const plan = calcularPlanCuotas({
    total: 30000,
    cantidadCuotas: 3,
    frecuencia: "mensual",
    fechaInicio: "2026-11-11",
  });
  assert.equal(
    describirVencimientos(plan, "mensual"),
    "el día 11 de cada mes",
  );
});

test("sin cuotas devuelve una descripción genérica", () => {
  assert.equal(describirVencimientos([], "semanal"), "según el cronograma");
});
