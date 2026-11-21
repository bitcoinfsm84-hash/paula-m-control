import { test } from "node:test";
import assert from "node:assert/strict";

import {
  MAX_OPCIONES_SONDEO,
  normalizarOpcionesSondeo,
  parseSondeo,
  porcentajeSondeo,
  sumarVotoSondeo,
} from "../src/lib/sondeos.ts";

/**
 * F3b — sondeos de demanda (piezas puras).
 */

test("parseSondeo valida y calcula el total", () => {
  const sondeo = parseSondeo({
    id: "s1",
    pregunta: "¿Qué color?",
    opciones: [
      { texto: "Negro", votos: 3 },
      { texto: "Beige", votos: 1 },
    ],
  });

  assert.ok(sondeo);
  assert.equal(sondeo.total, 4);
  assert.equal(sondeo.opciones[0]?.texto, "Negro");
});

test("parseSondeo descarta respuestas incompletas", () => {
  assert.equal(parseSondeo(null), null);
  assert.equal(parseSondeo({ id: "s", pregunta: "", opciones: [] }), null);
  assert.equal(
    parseSondeo({
      id: "s",
      pregunta: "Pregunta",
      opciones: [{ texto: "Una" }],
    }),
    null,
  );
  assert.equal(
    parseSondeo({
      id: "s",
      pregunta: "Pregunta",
      opciones: [{ texto: "A" }, { texto: "B" }, { texto: "C" }],
    })?.opciones.length,
    3,
  );
});

test("normalizarOpcionesSondeo limpia, deduplica y limita", () => {
  assert.deepEqual(normalizarOpcionesSondeo("Negro, Beige\nRosa"), [
    "Negro",
    "Beige",
    "Rosa",
  ]);
  assert.deepEqual(normalizarOpcionesSondeo("Negro, negro, NEGRO"), ["Negro"]);
  assert.deepEqual(normalizarOpcionesSondeo("  ,  , "), []);
  assert.equal(
    normalizarOpcionesSondeo("a,b,c,d,e,f,g,h").length,
    MAX_OPCIONES_SONDEO,
  );
  assert.deepEqual(normalizarOpcionesSondeo("x".repeat(81)), []);
});

test("porcentajes y suma de votos", () => {
  assert.equal(porcentajeSondeo(3, 4), 75);
  assert.equal(porcentajeSondeo(0, 0), 0);
  assert.equal(porcentajeSondeo(1, 3), 33);
  assert.deepEqual(sumarVotoSondeo([1, 0, 2], 1), [1, 1, 2]);
  assert.deepEqual(sumarVotoSondeo([1, 0], 5), [1, 0]);
});
