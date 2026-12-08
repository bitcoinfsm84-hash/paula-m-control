import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ETIQUETAS_VARIANTE,
  VARIANTES_TEMA_LANDING,
  cssVarsTemaLanding,
  etiquetaVarianteTema,
  muestraTemaLanding,
  normalizarTemaVariante,
} from "../src/lib/landingTemas.ts";
import { normalizarLandingConfig } from "../src/lib/landing.ts";
import { contraste, type RGB } from "../src/lib/paletas.ts";

function rgbDe(vars: Record<string, string>, clave: string): RGB {
  return vars[clave]
    .split(" ")
    .map((canal) => Number.parseInt(canal, 10)) as unknown as RGB;
}

function distanciaRgb(a: RGB, b: RGB): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

test("la variante se normaliza entre 0 y 2 y arranca en 0", () => {
  assert.equal(VARIANTES_TEMA_LANDING, 3);
  assert.equal(normalizarTemaVariante(undefined), 0);
  assert.equal(normalizarTemaVariante(-4), 0);
  assert.equal(normalizarTemaVariante(1.9), 1);
  assert.equal(normalizarTemaVariante(99), 2);
  assert.equal(etiquetaVarianteTema(2), ETIQUETAS_VARIANTE[2]);
  assert.equal(
    normalizarLandingConfig({ tema: "noir", diseno: "clasico" }).temaVariante,
    0,
  );
  assert.equal(
    normalizarLandingConfig({
      tema: "noir",
      temaVariante: 9,
      diseno: "clasico",
    }).temaVariante,
    2,
  );
});

test("las tres variantes cambian el material sin tocar la tinta", () => {
  const base = cssVarsTemaLanding("libreta", "dia", 0);
  const suave = cssVarsTemaLanding("libreta", "dia", 1);
  const profunda = cssVarsTemaLanding("libreta", "dia", 2);

  assert.notEqual(suave["--surface"], base["--surface"]);
  assert.notEqual(profunda["--surface"], base["--surface"]);
  assert.equal(suave["--ink"], base["--ink"]);
  assert.equal(profunda["--ink"], base["--ink"]);
  assert.notEqual(
    muestraTemaLanding("libreta", "dia", 1).surface,
    muestraTemaLanding("libreta", "dia", 0).surface,
  );
});

test("las variantes mantienen contraste AA de tinta sobre superficie", () => {
  for (const tema of [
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
  ]) {
    for (const modo of ["dia", "noche"] as const) {
      for (const variante of [0, 1, 2]) {
        const vars = cssVarsTemaLanding(tema, modo, variante);
        const ratio = contraste(
          rgbDe(vars, "--ink"),
          rgbDe(vars, "--surface"),
        );
        assert.ok(
          ratio >= 4.5,
          `${tema}/${modo}/${variante} tiene contraste ${ratio.toFixed(2)}`,
        );
      }
    }
  }
});

test("las variantes rotan el acento y el botón cambia de color", () => {
  for (const tema of [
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
  ]) {
    for (const modo of ["dia", "noche"] as const) {
      const base = rgbDe(cssVarsTemaLanding(tema, modo, 0), "--accent");
      const contraste1 = rgbDe(cssVarsTemaLanding(tema, modo, 1), "--accent");
      const profunda = rgbDe(cssVarsTemaLanding(tema, modo, 2), "--accent");

      assert.ok(
        distanciaRgb(base, contraste1) >= 35,
        `${tema}/${modo}: variante 1 no cambia lo suficiente el acento`,
      );
      assert.ok(
        distanciaRgb(base, profunda) >= 35,
        `${tema}/${modo}: variante 2 no cambia lo suficiente el acento`,
      );

      for (const vars of [
        cssVarsTemaLanding(tema, modo, 0),
        cssVarsTemaLanding(tema, modo, 1),
        cssVarsTemaLanding(tema, modo, 2),
      ]) {
        const accent = rgbDe(vars, "--accent");
        const sobreSurface = contraste(accent, rgbDe(vars, "--surface"));
        const sobrePaper = contraste(accent, rgbDe(vars, "--paper"));
        assert.ok(
          sobreSurface >= 4.5,
          `${tema}/${modo}: botón accent/surface ${sobreSurface.toFixed(2)}`,
        );
        assert.ok(
          sobrePaper >= 4.5,
          `${tema}/${modo}: texto accent/paper ${sobrePaper.toFixed(2)}`,
        );
      }
    }
  }
});
