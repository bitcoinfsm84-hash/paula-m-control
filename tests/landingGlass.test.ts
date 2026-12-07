import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("la landing tiene una capa atmosférica sin requests", () => {
  const view = leer("src/components/landing/landing-publica-view.tsx");
  const css = leer("src/app/globals.css");

  assert.match(view, /className="landing-atmosphere absolute inset-0"/);
  assert.match(css, /\.landing-atmosphere\s*\{/);
  assert.match(css, /radial-gradient/);
  assert.match(css, /repeating-linear-gradient/);
  assert.doesNotMatch(css, /\.landing-atmosphere[\s\S]{0,600}url\(/);
});

test("el vidrio queda translúcido, con relieve y borde visible", () => {
  const css = leer("src/app/globals.css");

  assert.match(css, /--landing-glass-alpha:\s*0\.6/);
  assert.match(css, /--landing-glass-blur:\s*18px/);
  assert.match(css, /backdrop-filter:\s*blur/);
  assert.match(css, /inset 0 1px 0/);
  assert.match(css, /border:\s*1px solid rgb\(var\(--line\)/);
  assert.match(css, /background-image:\s*linear-gradient/);
});

test("respeta transparencia reducida y contraste alto", () => {
  const css = leer("src/app/globals.css");

  assert.match(css, /prefers-reduced-transparency:\s*reduce/);
  assert.match(css, /prefers-contrast:\s*more/);
  assert.match(css, /--landing-glass-alpha:\s*0\.92/);
  assert.match(css, /backdrop-filter:\s*none/);
});

test("la navegación acompaña el vidrio de la landing", () => {
  const nav = leer("src/components/landing/landing-nav.tsx");

  assert.match(nav, /bg-paper\/90/);
  assert.match(nav, /backdrop-blur-lg/);
  assert.match(nav, /border-line\/70/);
});
