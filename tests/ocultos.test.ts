import { test } from "node:test";
import assert from "node:assert/strict";

import {
  estadoVisibilidad,
  etiquetaVisibilidad,
  fechaHoyLocal,
} from "../src/lib/producto.ts";
import { productosVisibles, type ProductoCatalogo } from "../src/lib/catalogo.ts";

/**
 * Fase 56 — productos ocultos con vencimiento.
 *
 * Fechas fijas lejanas (2000 / 2099) para no depender del día de la corrida.
 */

const PASADO = "2000-01-01";
const FUTURO = "2099-12-31";

function producto(extra: Partial<ProductoCatalogo> = {}): ProductoCatalogo {
  return {
    id: "p-1",
    nombre: "Aritos",
    categoria: "Accesorios",
    descripcion: null,
    precio_venta: 1000,
    stock_actual: 5,
    imagen_url: null,
    ...extra,
  };
}

/* -------------------------------------------------------------------------- */
/* estadoVisibilidad                                                          */
/* -------------------------------------------------------------------------- */

test("sin ocultar, el producto está visible", () => {
  assert.equal(estadoVisibilidad({}), "visible");
  assert.equal(estadoVisibilidad({ oculto: false }), "visible");
  assert.equal(estadoVisibilidad(null), "visible");
  assert.equal(estadoVisibilidad({ oculto: false, oculto_hasta: FUTURO }), "visible");
});

test("oculto sin fecha es indefinido", () => {
  assert.equal(estadoVisibilidad({ oculto: true }), "oculto");
  assert.equal(estadoVisibilidad({ oculto: true, oculto_hasta: null }), "oculto");
  // Fecha inválida: se trata como indefinido, nunca como visible.
  assert.equal(estadoVisibilidad({ oculto: true, oculto_hasta: "no-es-fecha" }), "oculto");
});

test("oculto con fecha futura sigue oculto; con fecha pasada vence", () => {
  assert.equal(estadoVisibilidad({ oculto: true, oculto_hasta: FUTURO }), "oculto");
  assert.equal(estadoVisibilidad({ oculto: true, oculto_hasta: PASADO }), "vencido");
  // El mismo día del vencimiento ya se muestra (hasta <= hoy).
  assert.equal(
    estadoVisibilidad({ oculto: true, oculto_hasta: "2026-11-21" }, "2026-11-21"),
    "vencido",
  );
  assert.equal(
    estadoVisibilidad({ oculto: true, oculto_hasta: "2026-11-22" }, "2026-11-21"),
    "oculto",
  );
});

test("fechaHoyLocal usa formato YYYY-MM-DD", () => {
  assert.equal(fechaHoyLocal(new Date(2026, 10, 5)), "2026-11-05");
  assert.match(fechaHoyLocal(), /^\d{4}-\d{2}-\d{2}$/);
});

/* -------------------------------------------------------------------------- */
/* etiquetaVisibilidad                                                        */
/* -------------------------------------------------------------------------- */

test("la etiqueta distingue indefinido, con fecha y vencido", () => {
  assert.equal(etiquetaVisibilidad({ oculto: false }), null);
  assert.equal(etiquetaVisibilidad({ oculto: true }), "Oculto");
  assert.equal(
    etiquetaVisibilidad({ oculto: true, oculto_hasta: FUTURO }),
    "Oculto hasta 31/12",
  );
  // Vencido: ya no se avisa que está oculto.
  assert.equal(etiquetaVisibilidad({ oculto: true, oculto_hasta: PASADO }), null);
});

/* -------------------------------------------------------------------------- */
/* productosVisibles                                                          */
/* -------------------------------------------------------------------------- */

test("productosVisibles descarta ocultos y deja los vencidos", () => {
  const visibles = productosVisibles([
    producto({ id: "visible", nombre: "A" }),
    producto({ id: "oculto", nombre: "B", oculto: true }),
    producto({ id: "futuro", nombre: "C", oculto: true, oculto_hasta: FUTURO }),
    producto({ id: "vencido", nombre: "D", oculto: true, oculto_hasta: PASADO }),
    producto({ id: "sin-stock", nombre: "E", stock_actual: 0 }),
  ]);

  assert.deepEqual(
    visibles.map((fila) => fila.id),
    ["visible", "vencido"],
  );
});
