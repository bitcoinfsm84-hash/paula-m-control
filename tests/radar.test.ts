import { test } from "node:test";
import assert from "node:assert/strict";

import {
  normalizarTextoBusqueda,
  parseBusquedasRadar,
  parseStockQuieto,
} from "../src/lib/radar.ts";

/**
 * F3a — piezas puras del radar de demanda.
 */

test("normalizarTextoBusqueda sanea y limita", () => {
  assert.equal(normalizarTextoBusqueda("  medias   messi "), "medias messi");
  assert.equal(normalizarTextoBusqueda("<b>medias</b>"), "b medias /b");
  assert.equal(normalizarTextoBusqueda("a"), "");
  assert.equal(normalizarTextoBusqueda(""), "");
  assert.equal(normalizarTextoBusqueda(null), "");
  assert.equal(normalizarTextoBusqueda("x".repeat(200)).length, 80);
});

test("parseBusquedasRadar mapea y descarta inválidas", () => {
  const items = parseBusquedasRadar({
    ok: true,
    busquedas: [
      { texto: "medias messi", veces: 4, ultima_vez: "2026-11-01T10:00:00Z" },
      { texto: "" },
      null,
    ],
  });

  assert.equal(items.length, 1);
  assert.equal(items[0]?.veces, 4);
  assert.equal(items[0]?.ultimaVez, "2026-11-01T10:00:00Z");

  assert.deepEqual(parseBusquedasRadar({ ok: false, motivo: "no_autorizado" }), []);
  assert.deepEqual(parseBusquedasRadar(null), []);
});

test("parseStockQuieto mapea y normaliza", () => {
  const items = parseStockQuieto({
    ok: true,
    dias: 45,
    productos: [
      {
        producto_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        nombre: "Aritos",
        categoria: "Accesorios",
        imagen_url: null,
        precio_venta: 1000,
        stock_actual: 3,
        creado_en: "2026-01-01T00:00:00Z",
      },
      { producto_id: "sin nombre" },
    ],
  });

  assert.equal(items.length, 1);
  assert.equal(items[0]?.stock, 3);
  assert.deepEqual(parseStockQuieto({ ok: false }), []);
});
