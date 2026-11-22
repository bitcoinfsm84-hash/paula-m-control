import { test } from "node:test";
import assert from "node:assert/strict";

import {
  SECCIONES_CATALOGO,
  comportamientoScroll,
} from "../src/components/catalogo/navegacion.ts";

test("los accesos rápidos apuntan a secciones existentes y únicas", () => {
  const ids = Object.values(SECCIONES_CATALOGO);
  assert.deepEqual(ids, [
    "combos",
    "intereses-comprador",
    "productos",
    "sondeo",
  ]);
  assert.equal(new Set(ids).size, ids.length);
});

test("el scroll programático respeta prefers-reduced-motion", () => {
  assert.equal(comportamientoScroll(true), "auto");
  assert.equal(comportamientoScroll(false), "smooth");
});
