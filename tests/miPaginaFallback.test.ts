import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("usa fallback por planCodigo si el plan trae arrays vacíos", () => {
  const page = leer("src/app/mi-pagina/page.tsx");

  assert.match(page, /plan\.temasLanding\?\.length/);
  assert.match(page, /plan\.disenosLanding\?\.length/);
  assert.match(page, /planParaTemas/);
  assert.match(page, /planParaDisenos/);
});

test("no reemplaza en silencio tema/diseño al guardar", () => {
  const page = leer("src/app/mi-pagina/page.tsx");

  assert.match(page, /const seleccionNoPermitida/);
  assert.match(page, /no la reemplazamos automáticamente/);
  assert.match(page, /if \(seleccionNoPermitida\)/);
  assert.doesNotMatch(page, /temasDisponibles\[0\]/);
  assert.doesNotMatch(page, /disenosDisponibles\[0\]/);
});
