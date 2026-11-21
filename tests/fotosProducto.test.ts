import { test } from "node:test";
import assert from "node:assert/strict";

import {
  productosSinFoto,
  tieneFotoProducto,
} from "../src/lib/producto.ts";

/**
 * Lucecita verde / filtro "Faltan fotos" (editor interno).
 */

const CON_FOTO = { id: "a", nombre: "Aritos", imagen_url: "https://x/foto.jpg" };
const SIN_FOTO = { id: "b", nombre: "Buzo", imagen_url: null };
const URL_VACIA = { id: "c", nombre: "Camisa", imagen_url: "   " };
const SIN_CAMPO = { id: "d", nombre: "Pantalón", imagen_url: undefined };

test("tieneFotoProducto detecta foto real", () => {
  assert.equal(tieneFotoProducto(CON_FOTO), true);
  assert.equal(tieneFotoProducto(SIN_FOTO), false);
  assert.equal(tieneFotoProducto(URL_VACIA), false);
  assert.equal(tieneFotoProducto(SIN_CAMPO), false);
  assert.equal(tieneFotoProducto(null), false);
  assert.equal(tieneFotoProducto(undefined), false);
});

test("productosSinFoto deja sólo los pendientes", () => {
  const pendientes = productosSinFoto([
    CON_FOTO,
    SIN_FOTO,
    URL_VACIA,
    SIN_CAMPO,
  ]);

  assert.deepEqual(
    pendientes.map((producto) => producto.id),
    ["b", "c", "d"],
  );
});

test("productosSinFoto no muta la lista original", () => {
  const productos = [CON_FOTO, SIN_FOTO];
  const copia = [...productos];
  productosSinFoto(productos);
  assert.deepEqual(productos, copia);
  // Lista vacía.
  assert.deepEqual(productosSinFoto([]), []);
});

test("tieneFotoProducto también mira la galería", () => {
  assert.equal(
    tieneFotoProducto({ imagen_url: null, imagenes: ["https://x/a.jpg"] }),
    true,
  );
  assert.equal(tieneFotoProducto({ imagen_url: null, imagenes: [] }), false);
  assert.equal(tieneFotoProducto({ imagen_url: null, imagenes: ["  "] }), false);
});
