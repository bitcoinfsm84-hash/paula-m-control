import { test } from "node:test";
import assert from "node:assert/strict";

import {
  daysFromToday,
  dueLabel,
  formatDateLong,
  formatDateShort,
  formatDateTime,
  formatMoney,
  formatMoneyParts,
  formatPercent,
  initials,
  parseISODate,
  toISODate,
  todayISO,
} from "../src/lib/format.ts";

/** Fecha ISO local a `dias` de hoy (para tests independientes del calendario). */
function isoConOffset(dias: number): string {
  const fecha = parseISODate(todayISO());
  fecha.setDate(fecha.getDate() + dias);
  return toISODate(fecha);
}

test("formatMoney: pesos con separador de miles y símbolo", () => {
  assert.equal(formatMoney(15000), "$ 15.000");
  assert.equal(formatMoney(0), "$ 0");
  assert.equal(formatMoney(1250000), "$ 1.250.000");
  assert.equal(formatMoney(-5000), "-$ 5.000");
  assert.equal(formatMoney(Number.NaN), "$ 0");
});

test("formatMoney compacto: k y M con coma decimal", () => {
  assert.equal(formatMoney(15000, { compact: true }), "$15k");
  assert.equal(formatMoney(1500, { compact: true }), "$1,5k");
  assert.equal(formatMoney(1250000, { compact: true }), "$1,3M");
  assert.equal(formatMoney(15000000, { compact: true }), "$15M");
  assert.equal(formatMoney(999, { compact: true }), "$999");
});

test("formatMoneyParts: entero sin $ y centavos sin coma", () => {
  assert.deepEqual(formatMoneyParts(15000), {
    integer: "15.000",
    decimals: "",
  });
  assert.deepEqual(formatMoneyParts(15000.5), {
    integer: "15.000",
    decimals: "50",
  });
  assert.deepEqual(formatMoneyParts(15000.05), {
    integer: "15.000",
    decimals: "05",
  });
  assert.deepEqual(formatMoneyParts(-15000.5), {
    integer: "-15.000",
    decimals: "50",
  });
  // El redondeo de centavos no rompe la parte entera.
  assert.deepEqual(formatMoneyParts(999.999), {
    integer: "1.000",
    decimals: "",
  });
});

test("formatPercent: escala 0-100 con coma decimal opcional", () => {
  assert.equal(formatPercent(12), "12%");
  assert.equal(formatPercent(12.4), "12%");
  assert.equal(formatPercent(12.45, 1), "12,5%");
  assert.equal(formatPercent(-3), "-3%");
  assert.equal(formatPercent(0), "0%");
});

test("toISODate y parseISODate trabajan en hora local (sin corrimiento UTC)", () => {
  // Las 23:30 locales del 11 ya son el 12 en UTC. Debe seguir siendo el 11.
  const noche = new Date(2026, 10, 11, 23, 30);
  assert.equal(toISODate(noche), "2026-11-11");

  const madrugada = new Date(2026, 10, 11, 0, 30);
  assert.equal(toISODate(madrugada), "2026-11-11");

  const parseada = parseISODate("2026-11-11");
  assert.equal(parseada.getFullYear(), 2026);
  assert.equal(parseada.getMonth(), 10);
  assert.equal(parseada.getDate(), 11);
  assert.equal(parseada.getHours(), 0);
  assert.equal(parseada.getMinutes(), 0);
  assert.equal(toISODate(parseada), "2026-11-11");
});

test("todayISO coincide con la fecha local de hoy", () => {
  assert.equal(todayISO(), toISODate(new Date()));
});

test("formatDateShort y formatDateLong en español", () => {
  assert.equal(formatDateShort("2026-11-11"), "11 nov");
  assert.equal(formatDateShort("2026-01-02"), "2 ene");
  assert.equal(formatDateLong("2026-11-11"), "miércoles 11 de noviembre");
  assert.equal(formatDateLong("2026-01-02"), "viernes 2 de enero");
});

test("formatDateTime: fecha corta + hora local de 24 horas", () => {
  const timestamp = new Date(2026, 10, 11, 20, 5).toISOString();
  assert.equal(formatDateTime(timestamp), "11 nov, 20:05");
  assert.equal(formatDateTime("2026-11-11"), "11 nov, 00:00");
});

test("daysFromToday: 0 hoy, positivo futuro, negativo vencido", () => {
  assert.equal(daysFromToday(isoConOffset(0)), 0);
  assert.equal(daysFromToday(isoConOffset(3)), 3);
  assert.equal(daysFromToday(isoConOffset(-5)), -5);
  assert.ok(Number.isNaN(daysFromToday("no-es-fecha")));
});

test("dueLabel: copy y tono según el vencimiento", () => {
  assert.deepEqual(dueLabel(isoConOffset(0)), {
    label: "Vence hoy",
    tone: "today",
  });
  assert.deepEqual(dueLabel(isoConOffset(1)), {
    label: "Vence mañana",
    tone: "soon",
  });
  assert.deepEqual(dueLabel(isoConOffset(5)), {
    label: "Vence en 5 días",
    tone: "soon",
  });
  assert.deepEqual(dueLabel(isoConOffset(15)), {
    label: `Vence el ${formatDateShort(isoConOffset(15))}`,
    tone: "later",
  });
  assert.deepEqual(dueLabel(isoConOffset(-1)), {
    label: "Venció ayer",
    tone: "overdue",
  });
  assert.deepEqual(dueLabel(isoConOffset(-3)), {
    label: "Vencida hace 3 días",
    tone: "overdue",
  });
});

test("initials: monograma de una o dos palabras", () => {
  assert.equal(initials("Marta Gómez"), "MG");
  assert.equal(initials("lucía"), "L");
  assert.equal(initials("María de los Ángeles"), "MA");
  assert.equal(initials("   "), "");
  assert.equal(initials("Ana  Paula  Ruiz"), "AP");
});
