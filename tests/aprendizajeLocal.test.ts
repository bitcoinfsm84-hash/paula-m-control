import { test } from "node:test";
import assert from "node:assert/strict";

import {
  aprendizajeVacio,
  afinidadProducto,
  borrarAprendizaje,
  leerAprendizaje,
  ordenarPorAfinidad,
  registrarAprendizaje,
  type AlmacenAprendizaje,
} from "../src/lib/aprendizajeLocal.ts";

function almacenFalso(): AlmacenAprendizaje & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => {
      datos.set(clave, valor);
    },
    removeItem: (clave) => {
      datos.delete(clave);
    },
  };
}

const productos = [
  { id: "p1", nombre: "Aritos", categoria: "Accesorios" },
  { id: "p2", nombre: "Vestido", categoria: "Ropa" },
  { id: "p3", nombre: "Taza", categoria: "Hogar" },
];

test("registra señales locales sin tocar la nube", () => {
  const almacen = almacenFalso();
  registrarAprendizaje("producto", "p1", almacen);
  registrarAprendizaje("producto", "p1", almacen);
  registrarAprendizaje("categoria", "Accesorios", almacen);
  const datos = leerAprendizaje(almacen);
  assert.equal(datos.productos.p1, 2);
  assert.equal(datos.categorias.Accesorios, 1);
});

test("ordena por afinidad sin quitar productos", () => {
  const almacen = almacenFalso();
  registrarAprendizaje("categoria", "Hogar", almacen);
  registrarAprendizaje("producto", "p3", almacen);
  const ordenados = ordenarPorAfinidad(productos, leerAprendizaje(almacen));
  assert.equal(ordenados.length, productos.length);
  assert.equal(ordenados[0].id, "p3");
});

test("las intenciones rápidas ajustan el orden local", () => {
  const datos = aprendizajeVacio();
  assert.ok(afinidadProducto(productos[2], datos, ["hogar-familia"]) > 0);
  assert.ok(afinidadProducto(productos[0], datos, ["para-regalar"]) > 0);
  assert.ok(
    afinidadProducto(productos[1], datos, ["estilo-femenino"]) > 0,
  );
});

test("borrar aprendizaje deja el dispositivo limpio", () => {
  const almacen = almacenFalso();
  registrarAprendizaje("busqueda", "regalo", almacen);
  borrarAprendizaje(almacen);
  assert.deepEqual(leerAprendizaje(almacen), aprendizajeVacio());
});
