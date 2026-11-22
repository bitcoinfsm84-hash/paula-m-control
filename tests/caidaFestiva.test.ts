import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  CAIDA_FESTIVA_POINTER_EVENTS,
  CAIDA_FESTIVA_Z_INDEX,
} from "../src/lib/calendarioEstacional.ts";

const css = readFileSync(
  new URL("../src/app/globals.css", import.meta.url),
  "utf8",
);

test("la capa ambiental no captura eventos y queda por encima del contenido", () => {
  assert.equal(CAIDA_FESTIVA_POINTER_EVENTS, "none");
  assert.ok(CAIDA_FESTIVA_Z_INDEX > 0);
  assert.match(css, /\.caida-festiva\s*\{[\s\S]*?pointer-events:\s*none/);
  assert.match(css, /\.caida-festiva svg\s*\{[\s\S]*?pointer-events:\s*none/);
});

test("reduced-motion apaga la animación de la caída", () => {
  assert.match(
    css,
    /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.caida-festiva\s*\{[\s\S]*?animation:\s*none\s*!important/,
  );
});
