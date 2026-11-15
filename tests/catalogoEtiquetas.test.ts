import assert from "node:assert/strict";
import test from "node:test";

import { normalizarEtiquetas } from "../src/lib/catalogo.ts";

test("normaliza mas_vendido y sus variantes", () => {
  assert.deepEqual(
    normalizarEtiquetas([
      "mas_vendido",
      "MAS_VENDIDO",
      "vendido",
      "Más vendido",
      "otra",
    ]),
    ["mas_vendido"],
  );
});

test("conserva las etiquetas comerciales válidas", () => {
  assert.deepEqual(
    normalizarEtiquetas(["nuevo", "oferta", "temporada", "NUEVO"]),
    ["nuevo", "oferta", "temporada"],
  );
});
