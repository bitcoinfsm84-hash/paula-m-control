import { test } from "node:test";
import assert from "node:assert/strict";

import {
  construirSerieMrr,
  conversionTrial,
  importeCompacto,
  variacionSerie,
} from "../src/components/superadmin/overview/serie.ts";

test("la serie de MRR tiene 12 puntos y termina en el MRR real", () => {
  const { puntos, demo } = construirSerieMrr(4500);
  assert.equal(puntos.length, 12);
  assert.equal(puntos[puntos.length - 1]?.valor, 4500);
  assert.equal(demo, false);
  assert.ok(puntos[0]!.valor < puntos[puntos.length - 1]!.valor);
});

test("sin MRR, la serie se marca como demo y no queda vacía", () => {
  const { puntos, demo } = construirSerieMrr(0);
  assert.equal(demo, true);
  assert.equal(puntos.length, 12);
  assert.ok(puntos.every((punto) => punto.valor > 0));
});

test("conversión trial y variación se calculan sin dividir por cero", () => {
  assert.equal(conversionTrial(6, 4), 60);
  assert.equal(conversionTrial(0, 0), 0);
  assert.equal(conversionTrial(0, 5), 0);
  assert.equal(variacionSerie([]), 0);
  assert.equal(
    variacionSerie([
      { etiqueta: "Ene", valor: 100 },
      { etiqueta: "Feb", valor: 150 },
    ]),
    50,
  );
});

test("los importes del eje se abrevian", () => {
  assert.equal(importeCompacto(0), "US$ 0");
  assert.equal(importeCompacto(950), "US$ 950");
  assert.equal(importeCompacto(4500), "US$ 5k");
  assert.equal(importeCompacto(1_200_000), "US$ 1.2M");
});
