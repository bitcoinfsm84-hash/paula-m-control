import assert from "node:assert/strict";
import test from "node:test";

import {
  filtrarPorPromocion,
  normalizarEtiquetas,
  type ProductoCatalogo,
} from "../src/lib/catalogo.ts";

function producto(
  id: string,
  etiquetas: string[],
  precioOferta: number | null = null,
): ProductoCatalogo {
  return {
    id,
    slug: id,
    nombre: id,
    categoria: "Vestidos",
    descripcion: null,
    codigo: null,
    variantes: [],
    etiquetas,
    precio_oferta: precioOferta,
    guia_talles: null,
    precio_venta: 100,
    stock_actual: 5,
    imagen_url: null,
  };
}

test("normaliza mas_vendido sin perder la etiqueta", () => {
  assert.deepEqual(
    normalizarEtiquetas([
      "mas_vendido",
      "MAS_VENDIDO",
      "vendido",
      "Más vendido",
      "otra",
    ]),
    ["mas_vendido"],
  );
});

test("el filtro de más vendidos acepta variantes inclusivas", () => {
  const productos = [
    producto("a", ["mas_vendido"]),
    producto("b", ["Más Vendido"]),
    producto("c", ["nuevo"]),
  ];

  assert.deepEqual(
    filtrarPorPromocion(productos, "vendidos").map((item) => item.id),
    ["a", "b"],
  );
});

test("ofertas incluye etiqueta o precio de oferta válido", () => {
  const productos = [
    producto("etiqueta", ["oferta"]),
    producto("precio", ["nuevo"], 80),
    producto("caro", ["nuevo"], 120),
    producto("sin-oferta", ["nuevo"]),
  ];

  assert.deepEqual(
    filtrarPorPromocion(productos, "ofertas").map((item) => item.id),
    ["etiqueta", "precio"],
  );
});

test("novedades y temporada filtran por etiqueta", () => {
  const productos = [
    producto("nuevo", ["nuevo"]),
    producto("temporada", ["temporada"]),
    producto("otro", []),
  ];

  assert.deepEqual(
    filtrarPorPromocion(productos, "novedades").map((item) => item.id),
    ["nuevo"],
  );
  assert.deepEqual(
    filtrarPorPromocion(productos, "temporada").map((item) => item.id),
    ["temporada"],
  );
});

test("sin filtro devuelve todos los productos", () => {
  const productos = [producto("a", []), producto("b", ["nuevo"])];
  assert.equal(filtrarPorPromocion(productos, null).length, 2);
});
