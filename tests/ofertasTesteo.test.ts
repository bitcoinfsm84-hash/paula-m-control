import { test } from "node:test";
import assert from "node:assert/strict";

import { seleccionarOfertasTesteo } from "../src/components/catalogo/ofertasTesteo.ts";

const base = {
  precio_venta: 1000,
  stock_actual: 10,
  etiquetas: [] as string[],
};

test("prioriza ofertas y no repite el producto del banner", () => {
  const seleccion = seleccionarOfertasTesteo(
    [
      { ...base, id: "activo", precio_oferta: 800 },
      { ...base, id: "oferta-2", precio_oferta: 700 },
      { ...base, id: "normal" },
    ],
    "activo",
  );

  assert.equal(seleccion?.titulo, "Ofertas");
  assert.deepEqual(
    seleccion?.items.map((item) => item.id),
    ["oferta-2"],
  );
});

test("sin ofertas cae a novedades/stock bajo sin duplicar el activo", () => {
  const seleccion = seleccionarOfertasTesteo(
    [
      { ...base, id: "activo", etiquetas: ["nuevo"] },
      { ...base, id: "bajo", stock_actual: 2 },
      { ...base, id: "otro" },
    ],
    "activo",
  );

  assert.equal(seleccion?.titulo, "Para probar");
  assert.deepEqual(
    seleccion?.items.map((item) => item.id),
    ["bajo"],
  );
});

test("sin candidatos devuelve null", () => {
  assert.equal(
    seleccionarOfertasTesteo([{ ...base, id: "activo", stock_actual: 2 }], "activo"),
    null,
  );
});
