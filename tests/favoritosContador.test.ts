import { test } from "node:test";
import assert from "node:assert/strict";

import { contarFavoritos } from "../src/lib/favoritosContador.ts";

/**
 * Bloque 4 — contador de guardados (♥ N) con incremento optimista.
 */

test("sin guardados no se muestra contador", () => {
  assert.equal(contarFavoritos(null, 0), null);
  assert.equal(contarFavoritos(undefined, 0), null);
  assert.equal(contarFavoritos(0, 0), null);
  assert.equal(contarFavoritos(Number.NaN, 0), null);
});

test("usa el total de la nube", () => {
  assert.equal(contarFavoritos(7, 0), 7);
  assert.equal(contarFavoritos("12", 0), 12);
});

test("suma el incremento local una sola vez", () => {
  assert.equal(contarFavoritos(null, 1), 1);
  assert.equal(contarFavoritos(0, 1), 1);
  assert.equal(contarFavoritos(7, 1), 8);
  // Valores inválidos o negativos no rompen.
  assert.equal(contarFavoritos(7, -1), 7);
  assert.equal(contarFavoritos(7, Number.NaN), 7);
});
