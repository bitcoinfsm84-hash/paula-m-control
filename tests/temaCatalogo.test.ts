import { test } from "node:test";
import assert from "node:assert/strict";

import {
  MODOS_CATALOGO,
  MODO_CATALOGO_DEFAULT,
  TEMAS_CATALOGO,
  TEMA_CATALOGO_DEFAULT,
  normalizarModoCatalogo,
  normalizarTemaCatalogo,
  resolverModoCatalogo,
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

test("el modo del catálogo acepta día/noche y normaliza el resto", () => {
  assert.equal(MODOS_CATALOGO.length, 2);
  assert.equal(normalizarModoCatalogo("dia"), "dia");
  assert.equal(normalizarModoCatalogo("noche"), "noche");
  assert.equal(normalizarModoCatalogo("otro"), MODO_CATALOGO_DEFAULT);
  assert.equal(normalizarModoCatalogo(null), MODO_CATALOGO_DEFAULT);
});

test("el modo del visitante pisa al del negocio y vuelve limpio a día", () => {
  assert.equal(resolverModoCatalogo("noche", null), "noche");
  assert.equal(resolverModoCatalogo("noche", "dia"), "dia");
  assert.equal(resolverModoCatalogo("dia", "noche"), "noche");
  assert.equal(resolverModoCatalogo("noche", "cualquier-cosa"), "noche");
  assert.equal(resolverModoCatalogo(undefined, "noche"), "noche");
  assert.equal(resolverModoCatalogo(undefined, undefined), "dia");
});
