import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { estadoControlCantidad } from "../src/lib/controlCantidad.ts";

const card = readFileSync(
  new URL("../src/components/catalogo/tarjeta-producto.tsx", import.meta.url),
  "utf8",
);
const promo = readFileSync(
  new URL("../src/components/catalogo/promo-relampago.tsx", import.meta.url),
  "utf8",
);
const control = readFileSync(
  new URL(
    "../src/components/catalogo/control-cantidad-consulta.tsx",
    import.meta.url,
  ),
  "utf8",
);

test("el control vuelve a Agregar cuando la cantidad llega a cero", () => {
  assert.deepEqual(estadoControlCantidad(0, 5), {
    modo: "agregar",
    cantidad: 0,
    tope: 5,
    puedeSumar: true,
    puedeRestar: false,
  });
});

test("el control resta hasta cero y suma respetando el stock", () => {
  assert.deepEqual(estadoControlCantidad(1, 3), {
    modo: "control",
    cantidad: 1,
    tope: 3,
    puedeSumar: true,
    puedeRestar: true,
  });
  assert.deepEqual(estadoControlCantidad(3, 3), {
    modo: "control",
    cantidad: 3,
    tope: 3,
    puedeSumar: false,
    puedeRestar: true,
  });
  assert.equal(estadoControlCantidad(3, 3).puedeSumar, false);
});

test("un producto sin stock no se puede sumar", () => {
  const estado = estadoControlCantidad(0, 0);
  assert.equal(estado.modo, "agregar");
  assert.equal(estado.puedeSumar, false);
});

test("la tarjeta usa el control compartido y la promo ya no muestra Agregar", () => {
  assert.match(card, /ControlCantidadConsulta/);
  assert.doesNotMatch(promo, /ControlCantidadConsulta/);
  assert.doesNotMatch(card, /Trash2/);
  assert.doesNotMatch(promo, /ShoppingBag/);
});

test("la carga rápida usa un carrito accesible en vez de texto", () => {
  assert.match(control, /ShoppingBag/);
  assert.match(control, /ml-auto h-10 w-10/);
  assert.match(control, /aria-label=\{`Agregar \$\{producto\.nombre\} a la consulta`\}/);
});
