import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  anteriorDestacado,
  siguienteDestacado,
} from "../src/components/catalogo/carrusel.ts";

const carrusel = readFileSync(
  new URL(
    "../src/components/catalogo/carrusel-destacados.tsx",
    import.meta.url,
  ),
  "utf8",
);
const bienvenida = readFileSync(
  new URL(
    "../src/components/catalogo/banner-bienvenida.tsx",
    import.meta.url,
  ),
  "utf8",
);

test("las flechas de destacados avanzan y retroceden en círculo", () => {
  assert.equal(siguienteDestacado(0, 4), 1);
  assert.equal(siguienteDestacado(3, 4), 0);
  assert.equal(anteriorDestacado(0, 4), 3);
  assert.equal(anteriorDestacado(2, 4), 1);
  assert.equal(siguienteDestacado(0, 0), 0);
});

test("el carrusel tiene flechas accesibles, indicador y rotación pausable", () => {
  assert.match(carrusel, /aria-label="Destacado anterior"/);
  assert.match(carrusel, /aria-label="Destacado siguiente"/);
  assert.match(carrusel, /setInterval/);
  assert.match(carrusel, /prefers-reduced-motion/);
  assert.match(carrusel, /indiceNormalizado \+ 1\}\/\{total/);
});

test("el bloque destacado muestra sólo título, sin precio ni CTA redundante", () => {
  assert.match(carrusel, /producto\.nombre/);
  assert.doesNotMatch(carrusel, /precioCatalogo|preciosProducto/);
  assert.doesNotMatch(carrusel, /Ver producto/);
});

test("la bienvenida usa el nombre real y la ocasión activa", () => {
  assert.match(bienvenida, /Bienvenida a \{negocio\.nombre_negocio\}/);
  assert.match(bienvenida, /Explorá el catálogo vivo/);
  assert.match(bienvenida, /coordiná por WhatsApp/);
  assert.match(bienvenida, /ocasion\.etiqueta/);
  assert.match(bienvenida, /ocasion\.diasRestantes/);
});
