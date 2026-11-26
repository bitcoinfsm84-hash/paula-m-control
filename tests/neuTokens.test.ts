import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * Contrato de la Fase 0 soft-UI (neumorfismo controlado).
 *
 * El flag `data-neu="on"` es obligatorio: con el flag apagado no debe haber
 * ningún cambio visual. El catálogo y el Superadmin quedan planos.
 */

const raiz = new URL("../", import.meta.url);
const leer = (ruta: string) => readFileSync(new URL(ruta, raiz), "utf8");

const CSS = leer("src/app/globals.css");
const TAILWIND = leer("tailwind.config.ts");
const LAYOUT = leer("src/app/layout.tsx");

test("define los tokens --neu-* y sus aliases históricos", () => {
  for (const token of [
    "--neu-hi",
    "--neu-lo",
    "--neu-hi-a",
    "--neu-lo-a",
    "--neu-hi-flat-a",
    "--neu-lo-flat-a",
    "--neu-d",
    "--neu-b",
    "--neu-raised",
    "--neu-inset",
    "--neu-flat",
    "--shadow-soft-raised",
    "--shadow-soft-pressed",
  ]) {
    assert.match(CSS, new RegExp(`${token}\\s*:`), `falta ${token}`);
  }
});

test("el relieve es sutil en claro y noche", () => {
  // Fase 1 ajustada: claro 0.55/0.07, noche 0.05/0.45.
  assert.match(CSS, /:root\s*\{[\s\S]*--neu-hi-a:\s*0\.55/);
  assert.match(CSS, /\.dark\s*\{[\s\S]*--neu-hi-a:\s*0\.05/);
  assert.match(CSS, /\.dark\s*\{[\s\S]*--neu-lo-a:\s*0\.45/);
  assert.match(CSS, /\.dark\s*\{[\s\S]*--neu-lo:\s*0 0 0/);
});

test("las clases neu/soft están gateadas por data-neu='on'", () => {
  assert.match(CSS, /\[data-neu="on"\]\s+\.neu-raised/);
  assert.match(CSS, /\[data-neu="on"\]\s+\.neu-inset/);
  assert.match(CSS, /\[data-neu="on"\]\s+\.neu-flat/);
  // Las clases heredadas de la Fase 93 también quedan apagadas por defecto.
  assert.match(CSS, /\[data-neu="on"\]\s+\.soft-raised/);
  assert.match(CSS, /\[data-neu="on"\]\s+\.soft-pressed/);
});

test("catálogo y superadmin quedan planos aunque el flag esté global", () => {
  assert.match(CSS, /\[data-neu="on"\]\s+\[data-catalogo-tema\]\s+\.neu-raised/);
  assert.match(CSS, /\[data-neu="on"\]\s+\.sa-shell\s+\.neu-raised/);
  assert.match(CSS, /\[data-catalogo-tema\]\s+\.neu-inset/);
  assert.match(CSS, /\.sa-shell\s+\.neu-inset/);
});

test("incluye móvil, contraste alto y forced-colors", () => {
  assert.match(CSS, /@media \(max-width: 640px\)/);
  assert.match(CSS, /prefers-contrast: more/);
  assert.match(CSS, /forced-colors: active/);
  assert.match(CSS, /prefers-reduced-motion: reduce/);
});

test("Tailwind expone los alias neu", () => {
  assert.match(TAILWIND, /neu:\s*"var\(--neu-raised\)"/);
  assert.match(TAILWIND, /"neu-inset":\s*"var\(--neu-inset\)"/);
  assert.match(TAILWIND, /"neu-flat":\s*"var\(--neu-flat\)"/);
});

test("el flag arranca apagado en el layout", () => {
  assert.match(LAYOUT, /data-neu="off"/);
  assert.doesNotMatch(LAYOUT, /data-neu="on"/);
});
