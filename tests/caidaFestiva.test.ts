import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  CAIDA_FESTIVA_LIMITES,
  CAIDA_FESTIVA_POINTER_EVENTS,
  CAIDA_FESTIVA_Z_INDEX,
  PARTICULAS_CAIDA_FESTIVA,
} from "../src/lib/calendarioEstacional.ts";

const css = readFileSync(
  new URL("../src/app/globals.css", import.meta.url),
  "utf8",
);
const componente = readFileSync(
  new URL("../src/components/catalogo/caida-festiva.tsx", import.meta.url),
  "utf8",
);

test("la capa ambiental se monta en body y no captura eventos", () => {
  assert.equal(CAIDA_FESTIVA_POINTER_EVENTS, "none");
  assert.ok(CAIDA_FESTIVA_Z_INDEX > 0);
  assert.ok(CAIDA_FESTIVA_Z_INDEX < 30, "debe quedar debajo de los controles z-30");
  assert.match(componente, /createPortal/);
  assert.match(componente, /document\.body/);
  assert.match(componente, /data-caida-montaje="body"/);
  assert.match(css, /\.caida-festiva\s*\{[\s\S]*?pointer-events:\s*none/);
  assert.match(css, /\.caida-festiva svg\s*\{[\s\S]*?pointer-events:\s*none/);
});

test("la caída es liviana: pocas partículas, chicas y lentas", () => {
  assert.ok(PARTICULAS_CAIDA_FESTIVA.length <= CAIDA_FESTIVA_LIMITES.maxParticulas);
  assert.ok(PARTICULAS_CAIDA_FESTIVA.length >= 7);
  assert.ok(PARTICULAS_CAIDA_FESTIVA.length <= 9);
  assert.ok(CAIDA_FESTIVA_LIMITES.maxParticulas <= 9);
  for (const particula of PARTICULAS_CAIDA_FESTIVA) {
    assert.ok(particula.size >= CAIDA_FESTIVA_LIMITES.minTamano);
    assert.ok(particula.size <= CAIDA_FESTIVA_LIMITES.maxTamano);
    assert.ok(Math.abs(particula.giro) <= CAIDA_FESTIVA_LIMITES.maxGiro);
    assert.ok(particula.duration >= CAIDA_FESTIVA_LIMITES.minDuracion);
    assert.ok(Math.abs(particula.drift) <= CAIDA_FESTIVA_LIMITES.maxDrift);
  }
  assert.match(css, /12%\s*\{\s*opacity:\s*0\.34;/);
  assert.match(css, /80%\s*\{\s*opacity:\s*0\.26;/);
  assert.doesNotMatch(
    css,
    /\.caida-festiva\s*\{[^}]*\bfilter:/,
    "la capa no debe cargar filtros GPU",
  );
  assert.doesNotMatch(
    css,
    /\.caida-festiva\s*\{[^}]*\bwill-change:/,
    "la capa no debe reservar capas GPU extra",
  );
});

test("la caída escalona posiciones y fases sin tramos largos vacíos", () => {
  const tops = PARTICULAS_CAIDA_FESTIVA.map((particula) => particula.top).sort(
    (a, b) => a - b,
  );
  const huecos = tops.slice(1).map((top, indice) => top - tops[indice]);
  assert.ok(Math.max(...huecos) <= 25);
  assert.equal(
    new Set(PARTICULAS_CAIDA_FESTIVA.map((particula) => particula.delay)).size,
    PARTICULAS_CAIDA_FESTIVA.length,
  );
  assert.match(
    css,
    /\.caida-festiva-capa\s*\{[\s\S]*?left:\s*50%;[\s\S]*?width:\s*min\(100vw,\s*75rem\)/,
  );
  assert.match(componente, /caida-festiva-capa/);
});

test("reduced-motion apaga la animación de la caída", () => {
  assert.match(
    css,
    /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.caida-festiva\s*\{[\s\S]*?animation:\s*none\s*!important/,
  );
  assert.match(
    css,
    /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.caida-festiva\s*\{[\s\S]*?opacity:\s*0\.16/,
  );
});
