import { test } from "node:test";
import assert from "node:assert/strict";

import {
  porcentajeUso,
  textoUso,
  tonoEstadoSuscripcion,
  tonoUso,
} from "../src/components/suscripcion/helpers.ts";

/**
 * Tests puros de la UI de suscripción (Fase 4).
 *
 * No repiten las reglas de `lib/suscripcion.ts` ni de `pagosInfo.ts`: cubren la
 * traducción a badges, textos de uso y barras que comparten Mi suscripción y el
 * panel de equipo.
 */

test("el estado de la suscripción elige el tono del badge", () => {
  assert.equal(tonoEstadoSuscripcion("trial"), "amber");
  assert.equal(tonoEstadoSuscripcion("activo"), "accent");
  assert.equal(tonoEstadoSuscripcion("vencido"), "danger");
  assert.equal(tonoEstadoSuscripcion(null), "neutral");
  assert.equal(tonoEstadoSuscripcion(undefined), "neutral");
});

test("el uso se muestra como X/límite y sin límite no inventa denominador", () => {
  assert.equal(textoUso(2, 3), "2/3");
  assert.equal(textoUso(0, 1), "0/1");
  assert.equal(textoUso(4, 4), "4/4");
  assert.equal(textoUso(2, null), "2");
  assert.equal(textoUso(2, undefined), "2");
  assert.equal(textoUso(null, 3), "0/3");
  assert.equal(textoUso(-2, -1), "0/0");
});

test("el porcentaje de uso queda entre 0 y 1", () => {
  assert.equal(porcentajeUso(2, 4), 0.5);
  assert.equal(porcentajeUso(0, 4), 0);
  assert.equal(porcentajeUso(4, 4), 1);
  assert.equal(porcentajeUso(6, 4), 1);
  assert.equal(porcentajeUso(2, 0), 0);
  assert.equal(porcentajeUso(2, null), 0);
  assert.equal(porcentajeUso(Number.NaN, 4), 0);
});

test("la barra se pone ámbar recién cuando el plan está lleno", () => {
  assert.equal(tonoUso(2, 3), "accent");
  assert.equal(tonoUso(3, 3), "amber");
  assert.equal(tonoUso(4, 3), "amber");
  assert.equal(tonoUso(0, 0), "accent");
  assert.equal(tonoUso(2, null), "accent");
});
