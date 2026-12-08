import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("el logo aparece sólo en el header, no duplicado en héroes", () => {
  const view = leer("src/components/landing/landing-publica-view.tsx");
  const nav = leer("src/components/landing/landing-nav.tsx");

  assert.doesNotMatch(view, /LogoMarca/);
  assert.doesNotMatch(view, /BienvenidaLanding/);
  assert.match(nav, /landing\.logoUrl/);
  assert.match(nav, /inicialesNegocio/);
});

test("la portada es fondo de los ocho héroes", () => {
  const view = leer("src/components/landing/landing-publica-view.tsx");

  assert.equal((view.match(/<FondoHeroe/g) ?? []).length, 8);
  assert.equal((view.match(/<VeloHeroe/g) ?? []).length, 8);
  assert.equal((view.match(/<PortadaLanding/g) ?? []).length, 1);
  assert.match(view, /function FondoHeroe/);
  assert.match(view, /absolute inset-0 h-full w-full object-cover/);
});

test("no queda el saludo duplicado en una franja aparte", () => {
  const view = leer("src/components/landing/landing-publica-view.tsx");

  assert.doesNotMatch(view, /¡Hola! Bienvenido a/);
  assert.doesNotMatch(view, /function BienvenidaLanding/);
});
