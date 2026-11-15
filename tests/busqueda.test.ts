import assert from "node:assert/strict";
import test from "node:test";

import { limpiarTextoBusqueda } from "../src/lib/busqueda.ts";

test("limpia comodines y separadores de PostgREST", () => {
  assert.equal(limpiarTextoBusqueda("  %_(),*'\" ;\\  "), "");
});

test("conserva letras, números y espacios internos", () => {
  assert.equal(limpiarTextoBusqueda("  Paula  M  "), "Paula  M");
  assert.equal(limpiarTextoBusqueda("cliente_123"), "cliente123");
});

test("recorta al máximo indicado", () => {
  assert.equal(limpiarTextoBusqueda("abcdefgh", 4), "abcd");
});

test("tolera null y undefined", () => {
  assert.equal(limpiarTextoBusqueda(null), "");
  assert.equal(limpiarTextoBusqueda(undefined), "");
});
