import { test } from "node:test";
import assert from "node:assert/strict";

import {
  MAX_DESTACADOS,
  destacadosDe,
  equilibrarPorPrecio,
  esDestacado,
  etiquetaDestacado,
  pesoDestacado,
} from "../src/components/catalogo/carrusel.ts";
import type { ProductoCatalogo } from "../src/lib/catalogo.ts";

function producto(extra: Partial<ProductoCatalogo> = {}): ProductoCatalogo {
  return {
    id: Math.random().toString(36).slice(2),
    nombre: "Aritos",
    categoria: "Accesorios",
    descripcion: null,
    precio_venta: 1000,
    stock_actual: 5,
    imagen_url: null,
    ...extra,
  };
}

test("sólo los etiquetados son destacados", () => {
  assert.equal(esDestacado(producto()), false);
  assert.equal(esDestacado(producto({ etiquetas: ["nuevo"] })), true);
  assert.equal(esDestacado(producto({ etiquetas: ["más vendido"] })), true);
  assert.equal(esDestacado(producto({ etiquetas: ["oferta"] })), true);
  assert.equal(esDestacado(producto({ etiquetas: ["temporada"] })), true);
  assert.equal(
    esDestacado(producto({ etiquetas: ["edición limitada"] })),
    true,
  );
  // Etiquetas de ocasión no etiquetan comercialmente el producto.
  assert.equal(esDestacado(producto({ etiquetas: ["regalo"] })), false);
  assert.equal(esDestacado(producto({ etiquetas: ["navidad"] })), false);
  // Sin stock no entra.
  assert.equal(esDestacado(producto({ etiquetas: ["nuevo"], stock_actual: 0 })), false);
});

test("pesoDestacado prioriza más vendido sobre oferta y nuevo", () => {
  assert.equal(pesoDestacado(producto({ etiquetas: ["más vendido"] })), 0);
  assert.equal(pesoDestacado(producto({ etiquetas: ["oferta"] })), 1);
  assert.equal(pesoDestacado(producto({ etiquetas: ["nuevo"] })), 2);
  assert.equal(pesoDestacado(producto({ etiquetas: ["temporada"] })), 3);
  assert.equal(
    pesoDestacado(producto({ etiquetas: ["edición limitada"] })),
    4,
  );
  assert.equal(pesoDestacado(producto()), 9);
  // Acentos y mayúsculas.
  assert.equal(pesoDestacado(producto({ etiquetas: ["MÁS VENDIDO"] })), 0);
});

test("destacadosDe no cae a 'con foto' y respeta el tope", () => {
  const conFotoSinEtiqueta = producto({
    imagen_url: "https://x/foto.jpg",
    etiquetas: [],
  });
  assert.deepEqual(destacadosDe([conFotoSinEtiqueta]), []);

  const muchos = Array.from({ length: 12 }, (_, i) =>
    producto({ id: `p-${i}`, nombre: `P${i}`, etiquetas: ["nuevo"] }),
  );
  assert.equal(destacadosDe(muchos).length, MAX_DESTACADOS);
  assert.equal(destacadosDe(muchos, 3).length, 3);
});

test("destacadosDe equilibra accesibles y de mayor valor", () => {
  const vendido = producto({ id: "vendido", etiquetas: ["más vendido"] });
  const oferta = producto({ id: "oferta", etiquetas: ["oferta"] });
  const nuevo = producto({ id: "nuevo", etiquetas: ["nuevo"] });
  const sinEtiqueta = producto({ id: "sin" });

  assert.deepEqual(
    destacadosDe([nuevo, sinEtiqueta, oferta, vendido]).map((fila) => fila.id),
    ["vendido", "nuevo", "oferta"],
  );
});

test("equilibrarPorPrecio alterna baratos y caros sin perder productos", () => {
  const filas = [
    producto({ id: "100", precio_venta: 100 }),
    producto({ id: "200", precio_venta: 200 }),
    producto({ id: "300", precio_venta: 300 }),
    producto({ id: "400", precio_venta: 400 }),
  ];
  assert.deepEqual(
    equilibrarPorPrecio(filas).map((fila) => fila.id),
    ["100", "300", "200", "400"],
  );
});
test("etiquetaDestacado usa una etiqueta corta y comercial", () => {
  assert.equal(
    etiquetaDestacado(producto({ etiquetas: ["oferta"] })),
    "Oferta",
  );
  assert.equal(
    etiquetaDestacado(producto({ precio_oferta: 800 })),
    "Oferta",
  );
  assert.equal(
    etiquetaDestacado(producto({ etiquetas: ["nueva temporada"] })),
    "Nueva temporada",
  );
  assert.equal(
    etiquetaDestacado(producto({ etiquetas: ["más vendido"] })),
    "Más vendido",
  );
  assert.equal(etiquetaDestacado(producto()), "Destacado");
  assert.equal(
    etiquetaDestacado(producto({ etiquetas: ["edición limitada"] })),
    "edición limitada",
  );
});
