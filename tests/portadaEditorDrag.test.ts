import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { limitesPortada } from "../src/lib/portadaRecorte.ts";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

const horizontal = { naturalWidth: 1600, naturalHeight: 900 };
const vertical = { naturalWidth: 900, naturalHeight: 1600 };

test("una foto horizontal se puede desplazar a los lados en 4:5", () => {
  const limite = limitesPortada(horizontal, 800, 1000, 1, 0);

  assert.ok(limite.x > 0.5, `x=${limite.x}`);
  assert.equal(limite.y, 0);
});

test("una foto vertical se puede desplazar arriba/abajo", () => {
  const limite = limitesPortada(vertical, 800, 1000, 1, 0);

  assert.equal(limite.x, 0);
  assert.ok(limite.y > 0, `y=${limite.y}`);
});

test("rotar 90° intercambia los ejes del encuadre", () => {
  const horizontalRotada = limitesPortada(horizontal, 800, 1000, 1, 90);
  const verticalRotada = limitesPortada(vertical, 800, 1000, 1, 90);

  assert.equal(horizontalRotada.x, 0);
  assert.ok(horizontalRotada.y > 0);
  assert.ok(verticalRotada.x > 0);
  assert.equal(verticalRotada.y, 0);
});

test("el zoom amplía el recorrido disponible", () => {
  const base = limitesPortada(horizontal, 800, 1000, 1, 0);
  const zoom = limitesPortada(horizontal, 800, 1000, 2, 0);

  assert.ok(zoom.x > base.x);
  assert.ok(zoom.y >= base.y);
});

test("el canvas captura puntero y bloquea scroll/touch", () => {
  const fuente = leer("src/components/landing/portada-editor.tsx");

  assert.match(fuente, /onPointerDown=\{iniciarArrastre\}/);
  assert.match(fuente, /onPointerMove=\{mover\}/);
  assert.match(fuente, /onPointerUp=\{terminarArrastre\}/);
  assert.match(fuente, /onPointerCancel=\{terminarArrastre\}/);
  assert.match(fuente, /setPointerCapture/);
  assert.match(fuente, /releasePointerCapture/);
  assert.match(fuente, /touchAction: "none"/);
  assert.match(fuente, /evento\.preventDefault\(\)/);
});
