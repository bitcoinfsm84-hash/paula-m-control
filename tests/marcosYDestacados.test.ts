import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  AVISO_FOTO_VERTICAL,
  esFotoVertical,
  mensajeFotoNoVertical,
} from "../src/lib/fotosOrientacion.ts";

const tarjeta = readFileSync(
  new URL("../src/components/catalogo/tarjeta-producto.tsx", import.meta.url),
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
const zoom = readFileSync(
  new URL("../src/components/catalogo/zoom-imagen-producto.tsx", import.meta.url),
  "utf8",
);
const filtros = readFileSync(
  new URL("../src/components/catalogo/carrusel.ts", import.meta.url),
  "utf8",
);
const css = readFileSync(
  new URL("../src/app/globals.css", import.meta.url),
  "utf8",
);

test("detecta fotos verticales y avisa por cuadradas u horizontales", () => {
  assert.equal(esFotoVertical(900, 1200), true);
  assert.equal(esFotoVertical(1200, 900), false);
  assert.equal(esFotoVertical(1000, 1000), false);
  assert.match(AVISO_FOTO_VERTICAL, /verticales \(3:4 o 4:5\)/);
  assert.equal(mensajeFotoNoVertical(900, 1200), null);
  assert.match(mensajeFotoNoVertical(1200, 900) ?? "", /recortan/);
});

test("tarjetas, destacados y promo usan marco vertical redondeado", () => {
  assert.match(css, /\.marco-foto-vertical\s*\{[\s\S]*?border-radius:\s*0\.75rem/);
  assert.match(tarjeta, /aspecto="4\/5"/);
  assert.match(tarjeta, /encuadre="cover"/);
  assert.match(tarjeta, /rounded-2xl/);
  assert.match(carrusel, /aspect-\[4\/5\]/);
  assert.match(carrusel, /object-cover/);
  assert.match(carrusel, /rounded-2xl/);
  assert.match(promo, /aspecto="4\/5"/);
  assert.match(promo, /encuadre="cover"/);
  assert.match(zoom, /rounded-2xl/);
  assert.match(zoom, /marco-foto-vertical/);
});

test("las etiquetas quedan por encima del marco de imagen", () => {
  assert.match(tarjeta, /z-20/);
  assert.match(carrusel, /z-20/);
  assert.match(promo, /z-20/);
});

test("destacados sale sólo de etiquetas comerciales, sin relleno de ocasión", () => {
  assert.match(filtros, /tieneEtiquetaComercial/);
  assert.match(filtros, /\.filter\(esDestacado\)/);
  assert.doesNotMatch(carrusel, /ocasion\.etiqueta|ocasion\?:/);
});
