import { test } from "node:test";
import assert from "node:assert/strict";

import { normalizarModulos } from "../src/lib/modulos.ts";

test("los módulos por defecto están activos", () => {
  assert.deepEqual(normalizarModulos(null), {
    catalogo: true,
    variantes: true,
    pitchMode: true,
  });
});

test("los módulos desactivados se respetan", () => {
  assert.deepEqual(
    normalizarModulos({
      catalogo: false,
      variantes: true,
      pitch_mode: false,
    }),
    {
      catalogo: false,
      variantes: true,
      pitchMode: false,
    },
  );
});
