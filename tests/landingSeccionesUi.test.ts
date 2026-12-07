import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("la landing se divide en las cuatro secciones con anclas", () => {
  const view = leer("src/components/landing/landing-publica-view.tsx");

  for (const id of ["inicio", "quienes-somos", "servicios", "contacto"]) {
    assert.match(view, new RegExp(`id="${id}"`));
  }
  assert.match(view, /<LandingNav/);
  assert.match(view, /<QuienesSomos/);
  assert.match(view, /<Servicios/);
  assert.match(view, /<Contacto/);
  assert.match(view, /landing-glass/);
  assert.match(view, /pointer-events-none/);

  const css = leer("src/app/globals.css");
  assert.match(css, /\.landing-glass/);
  assert.match(css, /prefers-reduced-transparency/);
  assert.match(css, /backdrop-filter/);
});

test("la navegación tiene modo escritorio y menú hamburguesa accesible", () => {
  const nav = leer("src/components/landing/landing-nav.tsx");

  assert.match(nav, /aria-expanded=\{abierto\}/);
  assert.match(nav, /aria-controls="landing-menu-movil"/);
  assert.match(nav, /evento\.key === "Escape"/);
  assert.match(nav, /md:flex/);
  assert.match(nav, /md:hidden/);
  assert.match(nav, /#inicio/);
  assert.match(nav, /#quienes-somos/);
  assert.match(nav, /#servicios/);
  assert.match(nav, /#contacto/);
  assert.match(nav, /landing\.catalogoUrl/);
});

test("el pie conserva la firma y el alta discreta", () => {
  const view = leer("src/components/landing/landing-publica-view.tsx");

  assert.match(view, /GADU Control, todos los derechos reservados\./);
  assert.match(view, /creado por Jacinto Cards/);
  assert.match(view, /Creá el tuyo/);
});
