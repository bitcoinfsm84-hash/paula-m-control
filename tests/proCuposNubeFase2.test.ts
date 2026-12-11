import { test } from "node:test";
import assert from "node:assert/strict";

import { validarPagoPro } from "../src/lib/proCupos.ts";

test("el pago Pro exige un período válido de 1 a 730 días", () => {
  assert.equal(validarPagoPro(30, 15000), null);
  assert.equal(validarPagoPro(90, 42750), null);
  assert.equal(validarPagoPro(1, 1), null);
  assert.equal(validarPagoPro(730, 1), null);

  assert.equal(validarPagoPro(0, 15000), "dias_invalidos");
  assert.equal(validarPagoPro(731, 15000), "dias_invalidos");
  assert.equal(validarPagoPro(30.5, 15000), "dias_invalidos");
});

test("el pago Pro exige un monto mayor a cero", () => {
  assert.equal(validarPagoPro(30, 0), "monto_invalido");
  assert.equal(validarPagoPro(30, -1), "monto_invalido");
  assert.equal(validarPagoPro(30, Number.NaN), "monto_invalido");
});
