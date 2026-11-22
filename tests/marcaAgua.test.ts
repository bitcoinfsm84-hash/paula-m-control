import { test } from "node:test";
import assert from "node:assert/strict";

import {
  MARCA_AGUA,
  textoMarcaAgua,
} from "../src/lib/marcaAgua.ts";
import {
  FIRMA_PLACA,
  textoFirmaPlaca,
} from "../src/lib/placa.ts";

const MARCA_EXACTA = "creado por @jacinto.cards";

test("la marca de agua es exacta y única", () => {
  assert.equal(MARCA_AGUA, MARCA_EXACTA);
  assert.equal(textoMarcaAgua(), MARCA_EXACTA);
  assert.equal(FIRMA_PLACA, MARCA_EXACTA);
  assert.equal(textoFirmaPlaca(), MARCA_EXACTA);
  assert.doesNotMatch(MARCA_AGUA, /jacinto\.cars/i);
  assert.equal((MARCA_AGUA.match(/creado por/g) ?? []).length, 1);
});
