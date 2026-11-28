import { test } from "node:test";
import assert from "node:assert/strict";

import { IDS_CATALOGO } from "../src/lib/paletas.ts";
import {
  MODOS_CATALOGO,
  MODO_CATALOGO_DEFAULT,
  TEMAS_CATALOGO,
  TEMA_CATALOGO_DEFAULT,
  normalizarModoCatalogo,
  normalizarTemaCatalogo,
  resolverModoCatalogo,
} from "../src/lib/temaCatalogo.ts";

const ESTRUCTURADAS = [
  "pizarra",
  "cobalto",
  "lavanda",
  "violeta",
  "durazno",
  "fucsia",
  "turquesa",
] as const;

const EXCLUIDAS = ["aurora", "sunset", "viola"] as const;

test("el catálogo acepta las 12 paletas habilitadas (5 base + 7 estructuradas)", () => {
  assert.equal(TEMAS_CATALOGO.length, 12);
  assert.equal(IDS_CATALOGO.length, 12);

  for (const id of ["libreta", "noir", "tinta", "rose", "bosque"]) {
    assert.equal(normalizarTemaCatalogo(id), id, `falta ${id}`);
  }
  for (const id of ESTRUCTURADAS) {
    assert.equal(normalizarTemaCatalogo(id), id, `falta ${id}`);
  }
});

test("Fucsia queda admitida y conserva su etiqueta", () => {
  assert.equal(normalizarTemaCatalogo("fucsia"), "fucsia");

  const fucsia = TEMAS_CATALOGO.find((tema) => tema.id === "fucsia");
  assert.ok(fucsia, "Fucsia no está en TEMAS_CATALOGO");
  assert.equal(fucsia.label, "Fucsia");
  assert.ok(fucsia.description.length > 0, "Fucsia sin descripción");
});

test("los 3 gradientes quedan fuera del catálogo", () => {
  for (const id of EXCLUIDAS) {
    assert.equal(
      normalizarTemaCatalogo(id),
      TEMA_CATALOGO_DEFAULT,
      `${id} no debería ser válido en el catálogo`,
    );
    assert.equal(
      TEMAS_CATALOGO.some((tema) => (tema.id as string) === id),
      false,
      `${id} no debería figurar en TEMAS_CATALOGO`,
    );
    assert.equal(
      (IDS_CATALOGO as readonly string[]).includes(id),
      false,
      `${id} no debería figurar en IDS_CATALOGO`,
    );
  }
});

test("un tema desconocido o vacío cae en Libreta", () => {
  assert.equal(normalizarTemaCatalogo("neon"), TEMA_CATALOGO_DEFAULT);
  assert.equal(normalizarTemaCatalogo(null), TEMA_CATALOGO_DEFAULT);
  assert.equal(normalizarTemaCatalogo(undefined), TEMA_CATALOGO_DEFAULT);
  assert.equal(normalizarTemaCatalogo(42), TEMA_CATALOGO_DEFAULT);
});

test("cada opción del catálogo tiene etiqueta y descripción", () => {
  for (const tema of TEMAS_CATALOGO) {
    assert.ok(tema.label.length > 0, `${tema.id} sin etiqueta`);
    assert.ok(tema.description.length > 0, `${tema.id} sin descripción`);
  }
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
