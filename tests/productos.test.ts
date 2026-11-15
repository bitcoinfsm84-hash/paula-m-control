import { test } from "node:test";
import assert from "node:assert/strict";

import { codigoEnUso, normalizarCodigo } from "../src/lib/producto.ts";
import { construirCategorias } from "../src/components/productos/categorias.ts";

/**
 * Helpers puros del panel de productos (Fase 10).
 *
 * No repiten los tests del catálogo: acá se cubre el SKU (normalización y
 * duplicados) y la lista de categorías sugeridas del formulario.
 */

test("normalizarCodigo pasa a mayúsculas y limpia los extremos", () => {
  assert.equal(normalizarCodigo(" ves-001 "), "VES-001");
  assert.equal(normalizarCodigo("abc"), "ABC");
  assert.equal(normalizarCodigo("  Ves-01  "), "VES-01");

  // Un código vacío no existe: la base lo guarda como null.
  assert.equal(normalizarCodigo(""), null);
  assert.equal(normalizarCodigo("   "), null);
  assert.equal(normalizarCodigo(null), null);
  assert.equal(normalizarCodigo(undefined), null);

  // Los espacios internos se respetan: el código es tal como se cargó.
  assert.equal(normalizarCodigo(" ves 001 "), "VES 001");
});

test("codigoEnUso compara sin distinguir mayúsculas", () => {
  const productos = [
    { id: "p1", codigo: "VES-001" },
    { id: "p2", codigo: null },
    { id: "p3" },
  ];

  assert.equal(codigoEnUso(productos, "ves-001"), true);
  assert.equal(codigoEnUso(productos, " VES-001 "), true);
  assert.equal(codigoEnUso(productos, "CAM-002"), false);

  // Sin código (o vacío) nunca hay duplicado.
  assert.equal(codigoEnUso(productos, ""), false);
  assert.equal(codigoEnUso(productos, "   "), false);
  assert.equal(codigoEnUso(productos, null), false);
  assert.equal(codigoEnUso(productos, undefined), false);

  // Al editar, el propio producto no cuenta como duplicado.
  assert.equal(codigoEnUso(productos, "ves-001", "p1"), false);
  assert.equal(codigoEnUso(productos, "ves-001", "p2"), true);
  assert.equal(codigoEnUso([], "VES-001"), false);
});

test("construirCategorias suma, deduplica, ignora vacías y ordena", () => {
  const categorias = construirCategorias(
    ["Ropa", "Calzado"],
    [" Ropa ", "General", "", null, undefined, "Accesorios", "  Accesorios  "],
  );

  assert.deepEqual(categorias, [
    "Accesorios",
    "Calzado",
    "General",
    "Ropa",
  ]);

  assert.deepEqual(construirCategorias(["Único"], []), ["Único"]);
  assert.deepEqual(construirCategorias([], []), []);
});
