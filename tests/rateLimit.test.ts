import assert from "node:assert/strict";
import test from "node:test";

import { crearLimitador } from "../src/lib/rateLimit.ts";

test("permite hasta el límite y bloquea el siguiente intento", () => {
  const limitador = crearLimitador({ limite: 5, ventanaMs: 15 * 60_000 });
  const ahora = 1_000_000;

  for (let i = 0; i < 5; i += 1) {
    assert.equal(limitador.consumir("auth:1.1.1.1", ahora).permitido, true);
  }

  const bloqueado = limitador.consumir("auth:1.1.1.1", ahora);
  assert.equal(bloqueado.permitido, false);
  assert.equal(bloqueado.restante, 0);
  assert.ok(bloqueado.reintentarEnSegundos > 0);
});

test("reinicia la ventana pasado el tiempo", () => {
  const limitador = crearLimitador({ limite: 1, ventanaMs: 1_000 });
  assert.equal(limitador.consumir("api:ip", 10_000).permitido, true);
  assert.equal(limitador.consumir("api:ip", 10_500).permitido, false);
  assert.equal(limitador.consumir("api:ip", 11_001).permitido, true);
});

test("cada IP y cada scope tienen su propio contador", () => {
  const limitador = crearLimitador({ limite: 1, ventanaMs: 5_000 });
  assert.equal(limitador.consumir("auth:a", 1).permitido, true);
  assert.equal(limitador.consumir("auth:b", 1).permitido, true);
  assert.equal(limitador.consumir("api:a", 1).permitido, true);
  assert.equal(limitador.consumir("auth:a", 2).permitido, false);
});

test("reiniciar limpia todos los contadores", () => {
  const limitador = crearLimitador({ limite: 1, ventanaMs: 5_000 });
  assert.equal(limitador.consumir("auth:a", 1).permitido, true);
  limitador.reiniciar();
  assert.equal(limitador.consumir("auth:a", 2).permitido, true);
});
