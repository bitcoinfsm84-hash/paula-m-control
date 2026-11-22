import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { cantidadDestacadosVisibles } from "../src/lib/promoRelampago.ts";

const vidriera = readFileSync(
  new URL("../src/components/catalogo/vidriera-catalogo.tsx", import.meta.url),
  "utf8",
);
const carrusel = readFileSync(
  new URL(
    "../src/components/catalogo/carrusel-destacados.tsx",
    import.meta.url,
  ),
  "utf8",
);
const promo = readFileSync(
  new URL("../src/components/catalogo/promo-relampago.tsx", import.meta.url),
  "utf8",
);

test("con promo activa el destacado muestra 1 y comparte fila", () => {
  assert.equal(cantidadDestacadosVisibles(true), 1);
  assert.match(vidriera, /grid w-full grid-cols-2 items-start gap-3/);
  assert.match(vidriera, /cantidadDestacadosVisibles/);
  assert.match(vidriera, /compacto/);
});

test("sin promo el destacado ocupa el ancho y muestra 2 productos", () => {
  assert.equal(cantidadDestacadosVisibles(false), 2);
  assert.match(vidriera, /flex w-full flex-col gap-3 sm:max-w-sm/);
  assert.match(carrusel, /grid-cols-2/);
  assert.match(carrusel, /cantidadVisible/);
});

test("la promo comparte fila y avisa al vencer para liberar el ancho", () => {
  assert.match(promo, /compacto/);
  assert.match(promo, /onCerrar/);
  assert.match(promo, /cuenta\?\.vencida/);
  assert.match(promo, /flex flex-col/);
});

test("el destacado conserva etiqueta superior, enlace y sólo título", () => {
  assert.match(carrusel, /z-20/);
  assert.match(carrusel, /aria-label=\{`Ver \$\{producto\.nombre\}`\}/);
  assert.match(carrusel, /producto\.nombre/);
  assert.doesNotMatch(carrusel, /precioCatalogo|preciosProducto|Ver producto/);
});
