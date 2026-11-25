import { test } from "node:test";
import assert from "node:assert/strict";

import {
  BOVEDA_HASPIN_TTL_MS,
  BOVEDA_IDLE_MS,
  BOVEDA_TTL_MS,
  claveEstado,
  claveHasPin,
  estadoAlDesbloquear,
  estadoVencido,
  leerHasPinCache,
  marcarActividad,
  minutosRestantes,
  parsearEstado,
  restanteMs,
  serializarEstado,
  serializarHasPin,
} from "../src/lib/bovedaSesion.ts";

/**
 * Reglas de la Bóveda de Contabilidad:
 * - 60 minutos absolutos desde el desbloqueo.
 * - 15 minutos sin actividad.
 * - Cualquier dato roto obliga a pedir el PIN otra vez.
 */

const T0 = 1_700_000_000_000;

test("las claves de storage incluyen el usuario", () => {
  assert.equal(claveEstado("abc"), "pm.boveda.unlocked.abc");
  assert.equal(claveHasPin("abc"), "pm.boveda.hasPin.abc");
});

test("serializa y reconstruye el estado", () => {
  const estado = estadoAlDesbloquear(T0);
  const crudo = serializarEstado(estado);
  assert.deepEqual(parsearEstado(crudo), estado);
});

test("un estado roto se descarta (no abre la bóveda)", () => {
  assert.equal(parsearEstado(null), null);
  assert.equal(parsearEstado(""), null);
  assert.equal(parsearEstado("no-json"), null);
  assert.equal(parsearEstado('{"at":0,"last":0}'), null);
  assert.equal(parsearEstado('{"at":"x","last":1}'), null);
});

test("vence a la hora exacta del desbloqueo aunque haya actividad", () => {
  const estado = marcarActividad(estadoAlDesbloquear(T0), T0 + BOVEDA_TTL_MS - 1);
  assert.equal(estadoVencido(estado, T0 + BOVEDA_TTL_MS - 1), false);
  assert.equal(estadoVencido(estado, T0 + BOVEDA_TTL_MS), true);
});

test("vence a los 15 minutos sin actividad", () => {
  const estado = estadoAlDesbloquear(T0);
  assert.equal(estadoVencido(estado, T0 + BOVEDA_IDLE_MS - 1), false);
  assert.equal(estadoVencido(estado, T0 + BOVEDA_IDLE_MS), true);
});

test("la actividad renueva sólo el contador de inactividad", () => {
  const estado = marcarActividad(estadoAlDesbloquear(T0), T0 + 5 * 60_000);
  assert.equal(estado.at, T0, "el tope absoluto no se mueve");
  assert.equal(estado.last, T0 + 5 * 60_000);
  // A los 61 minutos sigue vencida por el tope absoluto.
  assert.equal(estadoVencido(estado, T0 + 61 * 60_000), true);
});

test("restanteMs toma el mínimo entre tope absoluto e inactividad", () => {
  const estado = estadoAlDesbloquear(T0);
  // A los 10 minutos, faltan 5 para la inactividad y 50 para el tope.
  assert.equal(restanteMs(estado, T0 + 10 * 60_000), 5 * 60_000);
  // A los 50 minutos, faltan 10 para el tope y 15 para la inactividad (ya
  // venció por inactividad, así que resta 0).
  assert.equal(restanteMs(estado, T0 + 50 * 60_000), 0);
});

test("minutosRestantes redondea hacia arriba para mostrar en la UI", () => {
  const estado = estadoAlDesbloquear(T0);
  assert.equal(minutosRestantes(estado, T0), 15);
  assert.equal(minutosRestantes(estado, T0 + 14 * 60_000 + 30_000), 1);
  assert.equal(minutosRestantes(estado, T0 + 20 * 60_000), 0);
});

/* -------------------------------------------------------------------------- */
/* Caché de hasPin                                                            */
/* -------------------------------------------------------------------------- */

test("el hasPin cacheado se usa sólo dentro de la ventana", () => {
  const crudo = serializarHasPin({ valor: true, at: T0 });
  assert.equal(leerHasPinCache(crudo, T0 + 1_000), true);
  assert.equal(
    leerHasPinCache(crudo, T0 + BOVEDA_HASPIN_TTL_MS - 1),
    true,
  );
  assert.equal(leerHasPinCache(crudo, T0 + BOVEDA_HASPIN_TTL_MS + 1), null);
});

test("un hasPin roto no se toma como verdadero", () => {
  assert.equal(leerHasPinCache("", T0), null);
  assert.equal(leerHasPinCache("no-json", T0), null);
  assert.equal(
    leerHasPinCache(`{"v":false,"at":${T0}}`, T0),
    false,
  );
  assert.equal(leerHasPinCache('{"at":1}', T0), null);
});
