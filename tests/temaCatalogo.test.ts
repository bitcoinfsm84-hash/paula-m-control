import { test } from "node:test";
import assert from "node:assert/strict";

import {
  TEMAS_CATALOGO,
  TEMA_CATALOGO_DEFAULT,
  normalizarTemaCatalogo,
} from "../src/lib/temaCatalogo.ts";

test("el tema del catálogo solo acepta los cinco temas soportados", () => {
  assert.equal(TEMAS_CATALOGO.length, 5);
  assert.equal(normalizarTemaCatalogo("noir"), "noir");
  assert.equal(normalizarTemaCatalogo("tinta"), "tinta");
  assert.equal(normalizarTemaCatalogo("rose"), "rose");
  assert.equal(normalizarTemaCatalogo("bosque"), "bosque");
  assert.equal(normalizarTemaCatalogo("libreta"), "libreta");
});

test("un tema desconocido o vacío cae en Libreta", () => {
  assert.equal(normalizarTemaCatalogo("neon"), TEMA_CATALOGO_DEFAULT);
  assert.equal(normalizarTemaCatalogo(null), TEMA_CATALOGO_DEFAULT);
  assert.equal(normalizarTemaCatalogo(undefined), TEMA_CATALOGO_DEFAULT);
  assert.equal(normalizarTemaCatalogo(42), TEMA_CATALOGO_DEFAULT);
});
