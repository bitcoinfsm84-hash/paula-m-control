import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * Contrato del "Libreta soft-touch" (Fase 93).
 *
 * El relieve es opt-in: no debe reemplazar `.surface` ni `--shadow-paper`.
 * Este test protege tokens, clases y los fallbacks de accesibilidad.
 */

const CSS = readFileSync(
  new URL("../src/app/globals.css", import.meta.url),
  "utf8",
);

test("define el relieve suave sin tocar las sombras globales", () => {
  assert.match(CSS, /--shadow-soft-raised/);
  assert.match(CSS, /--shadow-soft-pressed/);
  assert.match(CSS, /\.soft-raised\s*\{/);
  assert.match(CSS, /\.soft-pressed\s*\{/);
  assert.match(CSS, /--shadow-paper:/);
});

test("incluye noche, móvil, reduced motion y forced colors", () => {
  assert.match(CSS, /@media \(max-width: 640px\)/);
  assert.match(CSS, /prefers-reduced-motion: reduce/);
  assert.match(CSS, /forced-colors: active/);
  assert.match(CSS, /\.dark\s*\{[\s\S]*--shadow-soft-raised/);
});

test("la clase raised conserva la superficie del tema", () => {
  assert.match(
    CSS,
    /\.soft-raised\s*\{[\s\S]*background-color:\s*rgb\(var\(--surface\)\)/,
  );
});
