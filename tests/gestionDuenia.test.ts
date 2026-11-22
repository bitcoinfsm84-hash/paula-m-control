import { test } from "node:test";
import assert from "node:assert/strict";

import {
  calcularResumenPresupuesto,
  normalizarNombreProveedor,
  validarPagoPresupuesto,
  type PagoPresupuesto,
} from "../src/lib/gestionDuenia.ts";

/**
 * Fase 66 — presupuestos, seña y pagos por avance (piezas puras).
 */

const sena: PagoPresupuesto = {
  monto: 1000,
  tipo: "sena",
  fecha: "2026-11-01",
};
const avance: PagoPresupuesto = {
  monto: 2000,
  tipo: "avance",
  fecha: "2026-11-15",
};

test("resumen con seña y avances", () => {
  assert.deepEqual(calcularResumenPresupuesto(5000, [sena, avance]), {
    total: 5000,
    pagado: 3000,
    sena: 1000,
    avances: 2000,
    saldo: 2000,
    porcentaje: 60,
  });
});

test("resumen sin pagos y con pagos incompletos", () => {
  assert.deepEqual(calcularResumenPresupuesto(5000, []), {
    total: 5000,
    pagado: 0,
    sena: 0,
    avances: 0,
    saldo: 5000,
    porcentaje: 0,
  });
  assert.equal(
    calcularResumenPresupuesto(0, [sena]).saldo,
    0,
  );
});

test("no permite pagar más que el saldo", () => {
  assert.equal(validarPagoPresupuesto(5000, [sena], 4000).ok, true);
  assert.equal(validarPagoPresupuesto(5000, [sena], 4001).ok, false);
  assert.equal(validarPagoPresupuesto(5000, [sena], 0).ok, false);
  assert.equal(validarPagoPresupuesto(5000, [sena], -10).ok, false);
});

test("normaliza el nombre del proveedor", () => {
  assert.equal(normalizarNombreProveedor("  Corralón   Norte "), "Corralón Norte");
  assert.equal(normalizarNombreProveedor(""), "");
  assert.equal(normalizarNombreProveedor("x".repeat(200)).length, 120);
});
