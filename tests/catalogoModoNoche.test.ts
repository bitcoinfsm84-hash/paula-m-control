import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { IDS_CATALOGO } from "../src/lib/paletas.ts";

const css = readFileSync(
  new URL("../src/app/globals.css", import.meta.url),
  "utf8",
);
const paletasCss = readFileSync(
  new URL("../src/app/paletas.css", import.meta.url),
  "utf8",
);

function bloqueDark(): string {
  const inicio = css.indexOf(":root.dark {");
  assert.ok(inicio >= 0, "falta el bloque :root.dark");
  const fin = css.indexOf("\n  }", inicio);
  assert.ok(fin > inicio, "bloque :root.dark incompleto");
  return css.slice(inicio, fin);
}

function rgb(bloque: string, nombre: string): [number, number, number] {
  const match = bloque.match(
    new RegExp(`--${nombre}:\\s*(\\d+)\\s+(\\d+)\\s+(\\d+)`),
  );
  assert.ok(match, `falta el token --${nombre}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function luminancia([r, g, b]: [number, number, number]): number {
  const canal = (valor: number) => {
    const normalizado = valor / 255;
    return normalizado <= 0.03928
      ? normalizado / 12.92
      : ((normalizado + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
}

function contraste(
  primero: [number, number, number],
  segundo: [number, number, number],
): number {
  const a = luminancia(primero);
  const b = luminancia(segundo);
  const claro = Math.max(a, b);
  const oscuro = Math.min(a, b);
  return (claro + 0.05) / (oscuro + 0.05);
}

test("el modo noche define fondos de body y tarjetas, no blanco fijo", () => {
  assert.match(
    css,
    /body:has\(\[data-catalogo-tema\]\[data-catalogo-modo="noche"\]\)\s*\{[\s\S]*?background-color:\s*rgb\(var\(--paper\)\)/,
  );
  assert.match(
    css,
    /\.catalogo-tema\.dark \.catalogo-card,[\s\S]*?background-color:\s*rgb\(var\(--surface\)\)/,
  );
  assert.match(
    css,
    /body:has\(\[data-catalogo-modo="noche"\]\) \.catalogo-card\s*\{[\s\S]*?background-color:\s*rgb\(var\(--surface\)\)/,
  );
});

test("los textos del modo noche superan contraste AA sobre la superficie", () => {
  const bloque = bloqueDark();
  const superficie = rgb(bloque, "surface");
  for (const token of ["ink", "ink-2", "ink-3", "danger"] as const) {
    const ratio = contraste(rgb(bloque, token), superficie);
    assert.ok(
      ratio >= 4.5,
      `--${token} sólo llega a ${ratio.toFixed(2)}:1 sobre --surface`,
    );
  }
});

test("las 12 paletas del catálogo tienen tokens de Día y Noche", () => {
  // Desde la Fase 93 los bloques salen del generador (paletas.css) para las 12
  // paletas habilitadas: 5 base + 7 estructuradas.
  for (const tema of IDS_CATALOGO) {
    assert.match(
      paletasCss,
      new RegExp(
        `body:has\\(\\[data-catalogo-tema="${tema}"\\]\\[data-catalogo-modo="noche"\\]\\)\\s*\\{[\\s\\S]*?--paper:`,
      ),
      `falta el bloque Noche de ${tema}`,
    );
    assert.match(
      paletasCss,
      new RegExp(
        `body:has\\(\\[data-catalogo-tema="${tema}"\\]\\[data-catalogo-modo="dia"\\]\\)\\s*\\{[\\s\\S]*?--paper:`,
      ),
      `falta el bloque Día de ${tema}`,
    );
  }
  assert.equal(IDS_CATALOGO.length, 12);
});

test("los tokens del catálogo ya no se escriben a mano en globals.css", () => {
  // Nada de bloques por paleta con valores fijos en el CSS global.
  assert.doesNotMatch(
    css,
    /body:has\(\[data-catalogo-tema="[a-z-]+"\]\)\s*\{/,
  );
  assert.doesNotMatch(
    css,
    /body:has\(\[data-catalogo-tema="[a-z-]+"\]\[data-catalogo-modo="[a-z]+"\]\)\s*\{/,
  );
  // Lo que queda es sólo shell (fondo, color-scheme, cards).
  assert.match(css, /body:has\(\[data-catalogo-tema\]\)\s*\{/);
});

test("el bloque de tokens de la app está anclado a :root", () => {
  // Si `.dark` no estuviera anclado, el wrapper del catálogo heredaría los
  // tokens de la app y pisaría la paleta del negocio (bug de cascada).
  assert.match(css, /^  :root\.dark\s*\{/m);
  assert.doesNotMatch(css, /^  \.dark\s*\{/m);
});
