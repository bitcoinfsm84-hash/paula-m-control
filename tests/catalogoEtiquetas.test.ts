import assert from "node:assert/strict";
import test from "node:test";

import { normalizarEtiquetas, agregarEtiquetaComercial } from "../src/lib/catalogo.ts";

test("normaliza mas_vendido y sus variantes", () => {
  assert.deepEqual(
    normalizarEtiquetas([
      "mas_vendido",
      "MAS_VENDIDO",
      "vendido",
      "Más vendido",
      "otra",
    ]),
    ["mas_vendido", "otra"],
  );
});

test("conserva las etiquetas comerciales válidas", () => {
  assert.deepEqual(
    normalizarEtiquetas(["nuevo", "oferta", "temporada", "NUEVO"]),
    ["nuevo", "oferta", "temporada"],
  );
});

test("crea etiquetas libres sin duplicar ni romper las existentes", () => {
  assert.deepEqual(
    agregarEtiquetaComercial(["nuevo"], "  Edición limitada  "),
    ["nuevo", "edición limitada"],
  );
  assert.deepEqual(
    agregarEtiquetaComercial(["nuevo", "edición limitada"], "Edición Limitada"),
    ["nuevo", "edición limitada"],
  );
  assert.deepEqual(agregarEtiquetaComercial(["nuevo"], "<b></b>"), ["nuevo"]);
  assert.deepEqual(
    normalizarEtiquetas(["regalo corporativo", "REGALO CORPORATIVO"]),
    ["regalo corporativo"],
  );
});
