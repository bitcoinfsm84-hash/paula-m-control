import { test } from "node:test";
import assert from "node:assert/strict";

import { parseRankingFavoritos } from "../src/lib/favoritosRanking.ts";

/**
 * Fase 60 — parser puro del ranking anónimo de favoritos.
 */

test("mapea el ranking y normaliza los contadores", () => {
  const items = parseRankingFavoritos({
    ok: true,
    productos: [
      {
        producto_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        nombre: "Aritos",
        categoria: "Accesorios",
        imagen_url: "https://x/foto.jpg",
        precio_venta: 1000,
        stock_actual: 5,
        activo: true,
        oculto: false,
        favoritos: 12,
      },
      {
        producto_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        nombre: "Buzo",
        precio_venta: "500",
        stock_actual: "0",
        activo: false,
        oculto: true,
        favoritos: -3,
      },
    ],
  });

  assert.equal(items.length, 2);
  assert.equal(items[0]?.favoritos, 12);
  assert.equal(items[0]?.imagenUrl, "https://x/foto.jpg");
  assert.equal(items[1]?.favoritos, 0);
  assert.equal(items[1]?.stock, 0);
  assert.equal(items[1]?.activo, false);
  assert.equal(items[1]?.oculto, true);
});

test("ignora filas inválidas y respuestas sin permiso", () => {
  assert.deepEqual(
    parseRankingFavoritos({ ok: true, productos: [{ nombre: "sin id" }, null] }),
    [],
  );
  assert.deepEqual(parseRankingFavoritos({ ok: false, motivo: "no_autorizado" }), []);
  assert.deepEqual(parseRankingFavoritos(null), []);
});
