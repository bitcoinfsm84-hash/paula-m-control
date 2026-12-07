import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

/**
 * El pie público debe conservar la firma y sumar un acceso discreto al alta,
 * sin mostrar URLs largas ni competir con el catálogo del cliente.
 */
test("el pie de la landing conserva GADU y suma 'Creá el tuyo'", () => {
  const landing = leer("src/components/landing/landing-publica-view.tsx");

  assert.match(landing, /GADU Control, todos los derechos reservados\./);
  assert.match(landing, /creado por Jacinto Cards/);
  assert.match(landing, /Creá el tuyo/);
  assert.match(landing, /href="\/inicio"/);
  assert.match(landing, /instagram\.com\/jacinto\.cards/);
});

test("el catálogo público mantiene su enlace discreto al alta", () => {
  const shell = leer("src/components/layout/app-shell.tsx");

  assert.match(shell, /Creá tu catálogo/);
  assert.match(shell, /mostrarLinkCatalogo/);
  assert.match(shell, /href="\/inicio"/);
});
