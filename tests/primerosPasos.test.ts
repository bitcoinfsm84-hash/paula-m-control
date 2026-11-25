import { test } from "node:test";
import assert from "node:assert/strict";

import {
  PASOS_PRIMEROS_PASOS,
  etiquetaPasoMoneda,
  monedaInicialPrimerosPasos,
  requiereConfirmarMoneda,
} from "../src/lib/primerosPasos.ts";

/**
 * Regla del gate de moneda en primeros pasos (Fase 87).
 *
 * Sólo la dueña (admin) ve el paso cuando la base tiene la columna y todavía
 * no hay confirmación. Sin columna (`undefined`) no se molesta a nadie.
 */

test("el gate sólo aplica a admin con moneda pendiente", () => {
  assert.equal(
    requiereConfirmarMoneda({ rol: "admin", monedaConfirmadaEn: null }),
    true,
  );

  // Ya confirmada.
  assert.equal(
    requiereConfirmarMoneda({
      rol: "admin",
      monedaConfirmadaEn: "2026-11-25T12:00:00.000Z",
    }),
    false,
  );

  // Base sin Fase 87: no se muestra el paso.
  assert.equal(
    requiereConfirmarMoneda({ rol: "admin", monedaConfirmadaEn: undefined }),
    false,
  );

  // Empleadas / revendedoras / superadmin no lo ven.
  assert.equal(
    requiereConfirmarMoneda({ rol: "empleado", monedaConfirmadaEn: null }),
    false,
  );
  assert.equal(
    requiereConfirmarMoneda({ rol: "revendedor", monedaConfirmadaEn: null }),
    false,
  );
  assert.equal(
    requiereConfirmarMoneda({ rol: "superadmin", monedaConfirmadaEn: null }),
    false,
  );

  // Sin datos de acceso.
  assert.equal(requiereConfirmarMoneda(null), false);
  assert.equal(requiereConfirmarMoneda(undefined), false);
  assert.equal(requiereConfirmarMoneda({}), false);
});

test("la moneda inicial del selector se sanea", () => {
  assert.equal(monedaInicialPrimerosPasos("USD"), "USD");
  assert.equal(monedaInicialPrimerosPasos("ARS"), "ARS");
  assert.equal(monedaInicialPrimerosPasos("usd"), "ARS");
  assert.equal(monedaInicialPrimerosPasos(null), "ARS");
  assert.equal(monedaInicialPrimerosPasos(undefined), "ARS");
});

test("los primeros pasos arrancan por la moneda", () => {
  assert.equal(PASOS_PRIMEROS_PASOS.length, 3);
  assert.equal(PASOS_PRIMEROS_PASOS[0]?.id, "moneda");
  assert.equal(PASOS_PRIMEROS_PASOS[1]?.id, "datos");
  assert.equal(PASOS_PRIMEROS_PASOS[2]?.id, "producto");
  assert.ok(PASOS_PRIMEROS_PASOS.every((paso) => paso.detalle.length > 0));
  assert.equal(etiquetaPasoMoneda(), "Primeros pasos · 1 de 3");
});
