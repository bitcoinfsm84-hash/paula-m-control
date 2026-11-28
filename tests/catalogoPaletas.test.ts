import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  OBJETIVOS,
  PALETAS_CATALOGO,
  contraste,
  peorContraste,
  tokensDesdePaleta,
  type ModoPaleta,
} from "../src/lib/paletas.ts";

/**
 * Opción A — Catálogo público con paletas generadas.
 *
 * El catálogo dejó de tener tokens escritos a mano: los 10 bloques (5 paletas
 * × Día/Noche) salen de `tokensDesdePaleta`. Acá se verifica que:
 *  1. cada bloque cumpla AA sobre los tres fondos;
 *  2. el CSS emitido coincida con el generador (nadie lo editó a mano);
 *  3. el shell (fondo, tarjetas, caída festiva) siga coherente.
 */

const paletasCss = readFileSync(
  new URL("../src/app/paletas.css", import.meta.url),
  "utf8",
).replace(/\r\n/g, "\n");

const globals = readFileSync(
  new URL("../src/app/globals.css", import.meta.url),
  "utf8",
);

const wrapper = readFileSync(
  new URL("../src/components/catalogo/tema-catalogo.tsx", import.meta.url),
  "utf8",
);

const MODOS: ReadonlyArray<ModoPaleta> = ["dia", "noche"];

function escapar(valor: string): string {
  return valor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function bloqueCatalogo(id: string, modo: ModoPaleta): string {
  const selector = `body:has([data-catalogo-tema="${id}"][data-catalogo-modo="${modo}"])`;
  const patron = new RegExp(`${escapar(selector)}\\s*\\{([^}]*)\\}`);
  const match = paletasCss.match(patron);
  assert.ok(match, `falta el bloque ${selector}`);
  return match[1];
}

function tokenDe(bloque: string, nombre: string): string {
  const match = bloque.match(new RegExp(`--${nombre}:\\s*([^;]+);`));
  assert.ok(match, `falta --${nombre} en el bloque del catálogo`);
  return match[1].trim();
}

/** `#RRGGBB` → `r g b` (el formato del CSS emitido). */
function triplete(hex: string): string {
  const limpio = hex.replace("#", "");
  return [0, 2, 4]
    .map((inicio) => parseInt(limpio.slice(inicio, inicio + 2), 16))
    .join(" ");
}

test("el catálogo acepta 12 paletas: las 5 base y las 7 estructuradas", () => {
  assert.deepEqual(
    PALETAS_CATALOGO.map((paleta) => paleta.id),
    [
      "libreta",
      "noir",
      "tinta",
      "rose",
      "bosque",
      "pizarra",
      "cobalto",
      "lavanda",
      "violeta",
      "durazno",
      "fucsia",
      "turquesa",
    ],
  );
  assert.equal(PALETAS_CATALOGO.length, 12);
});

test("los 3 gradientes no emiten bloques de catálogo", () => {
  for (const id of ["aurora", "sunset", "viola"] as const) {
    assert.equal(
      paletasCss.includes(`body:has([data-catalogo-tema="${id}"]`),
      false,
      `${id} no debería tener bloque de catálogo`,
    );
  }
});

test("Fucsia tiene bloque Día y Noche con AA", () => {
  for (const modo of MODOS) {
    const bloque = bloqueCatalogo("fucsia", modo);
    const tokens = tokensDesdePaleta(
      PALETAS_CATALOGO.find((paleta) => paleta.id === "fucsia")!,
      modo,
    );
    assert.equal(tokenDe(bloque, "paper"), triplete(tokens.paper));
    assert.equal(tokenDe(bloque, "ink-3"), triplete(tokens.ink3));
    const fondos = [tokens.paper, tokens.surface, tokens.surface2];
    assert.ok(peorContraste(tokens.ink3, fondos) >= OBJETIVOS.ink3);
  }
});

for (const paleta of PALETAS_CATALOGO) {
  for (const modo of MODOS) {
    test(`AA catálogo ${paleta.id} · ${modo}`, () => {
      const tokens = tokensDesdePaleta(paleta, modo);
      const fondos = [tokens.paper, tokens.surface, tokens.surface2];

      const casos: ReadonlyArray<[string, string, number]> = [
        ["--ink", tokens.ink, OBJETIVOS.ink],
        ["--ink-2", tokens.ink2, OBJETIVOS.ink2],
        ["--ink-3", tokens.ink3, OBJETIVOS.ink3],
        ["--accent", tokens.accent, OBJETIVOS.accent],
        ["--accent-ink", tokens.accentInk, OBJETIVOS.accentInk],
        ["--secondary-ink", tokens.secondaryInk, OBJETIVOS.secondaryInk],
      ];

      for (const [nombre, color, objetivo] of casos) {
        const ratio = peorContraste(color, fondos);
        assert.ok(
          ratio >= objetivo,
          `${paleta.id} ${modo}: ${nombre} = ${ratio.toFixed(2)}:1 (mínimo ${objetivo})`,
        );
      }

      // Precios y señales sobre la tarjeta.
      for (const [nombre, color] of [
        ["--amber", tokens.amber],
        ["--danger", tokens.danger],
        ["--success", tokens.success],
      ] as const) {
        assert.ok(
          peorContraste(color, [tokens.surface, tokens.surface2]) >= 4.5,
          `${paleta.id} ${modo}: ${nombre} no llega a AA sobre la tarjeta`,
        );
      }

      assert.ok(
        contraste(tokens.accentInk, tokens.accentSoft) >= 4.5,
        `${paleta.id} ${modo}: acento sobre su chip no llega a AA`,
      );
    });
  }
}

test("cada bloque del catálogo coincide con el generador", () => {
  for (const paleta of PALETAS_CATALOGO) {
    for (const modo of MODOS) {
      const tokens = tokensDesdePaleta(paleta, modo);
      const bloque = bloqueCatalogo(paleta.id, modo);

      assert.equal(
        tokenDe(bloque, "ink-3"),
        triplete(tokens.ink3),
        `${paleta.id} ${modo}: --ink-3 desincronizado`,
      );
      assert.equal(tokenDe(bloque, "surface"), triplete(tokens.surface));
      assert.equal(tokenDe(bloque, "accent"), triplete(tokens.accent));
      // Material y secundaria también viajan al catálogo (E4).
      assert.equal(tokenDe(bloque, "shadow-ink"), triplete(tokens.shadowInk));
      assert.equal(tokenDe(bloque, "secondary"), triplete(tokens.secondary));
      assert.match(
        bloque,
        new RegExp(`color-scheme:\\s*${modo === "dia" ? "light" : "dark"};`),
      );
    }
  }
});

test("el Día del catálogo ya no usa el ink-3 que fallaba AA", () => {
  // 133 127 114 era el valor viejo (3.53:1 sobre el papel de Libreta).
  const libreta = bloqueCatalogo("libreta", "dia");
  assert.notEqual(tokenDe(libreta, "ink-3"), "133 127 114");
  assert.doesNotMatch(paletasCss, /--ink-3:\s*133 127 114;/);
});

test("el shell del catálogo queda mínimo y sin blancos fijos", () => {
  // Las tarjetas usan la superficie del tema.
  assert.match(
    globals,
    /\.catalogo-card\s*\{\s*background-color:\s*rgb\(var\(--surface\)\);/,
  );
  assert.doesNotMatch(globals, /\.catalogo-card\s*\{[^}]*#ffffff/);
  assert.match(
    globals,
    /body:has\(\[data-catalogo-modo="noche"\]\) \.catalogo-card\s*\{[\s\S]*?color:\s*rgb\(var\(--ink\)\)/,
  );

  // Marco de fotos y caída festiva siguen coherentes.
  assert.match(
    globals,
    /\.marco-foto-vertical\s*\{[\s\S]*?background-color:\s*rgb\(var\(--surface\)\)/,
  );
  assert.match(globals, /caida-festiva[\s\S]{0,400}pointer-events:\s*none/);
});

test("el wrapper del catálogo no puede pisar los tokens con .dark", () => {
  // Los tokens de la app están anclados a :root; `.dark` a secas le ganaría
  // al body del catálogo en Noche.
  assert.match(globals, /^  :root\.dark\s*\{/m);
  assert.doesNotMatch(globals, /^  \.dark\s*\{/m);

  // El wrapper conserva la clase (para `.catalogo-tema.dark .catalogo-card`)
  // y el modo siempre explícito.
  assert.match(wrapper, /data-catalogo-modo=\{modo\}/);
  assert.match(wrapper, /modo === "noche" \? "dark" : ""/);
});
