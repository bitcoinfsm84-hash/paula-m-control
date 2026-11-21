import { test } from "node:test";
import assert from "node:assert/strict";

import {
  agregarExtra,
  ajustarLinea,
  descuentoValido,
  disponiblesParaAgregar,
  fotoProductoCombo,
  inicialesProductoCombo,
  lineasDesdeCombo,
  mensajeCombo,
  quitarLinea,
  totalCombo,
  type ComboCatalogo,
  type LineaCombo,
} from "../src/lib/combos.ts";
import type { ProductoCatalogo } from "../src/lib/catalogo.ts";

/**
 * Fase 58 — cálculo de combos (base con descuento, extras a precio de lista).
 */

function producto(extra: Partial<ProductoCatalogo> = {}): ProductoCatalogo {
  return {
    id: extra.id ?? Math.random().toString(36).slice(2),
    nombre: "Aritos",
    categoria: "Accesorios",
    descripcion: null,
    precio_venta: 1000,
    stock_actual: 10,
    imagen_url: null,
    ...extra,
  };
}

function combo(items: ComboCatalogo["items"]): ComboCatalogo {
  return {
    id: "combo-1",
    slug: "combo-verano",
    nombre: "Combo Verano",
    descripcion: null,
    imagen_url: null,
    etiqueta: null,
    descuento_pct: 10,
    items,
  };
}

/* -------------------------------------------------------------------------- */
/* Totales                                                                    */
/* -------------------------------------------------------------------------- */

test("totalCombo descuenta sólo la base y suma extras a precio de lista", () => {
  const lineas: LineaCombo[] = [
    {
      id: "a:base",
      producto: producto({ id: "a", precio_venta: 1000 }),
      cantidad: 2,
      base: true,
    },
    {
      id: "b:extra",
      producto: producto({ id: "b", precio_venta: 500 }),
      cantidad: 1,
      base: false,
    },
  ];

  const total = totalCombo(lineas, 10);
  assert.equal(total.subtotalBase, 2000);
  assert.equal(total.subtotalExtras, 500);
  assert.equal(total.descuento, 200);
  assert.equal(total.total, 2300);
  assert.equal(total.unidades, 3);
});

test("descuentoValido acota a 0..50 y redondea", () => {
  assert.equal(descuentoValido(10), 10);
  assert.equal(descuentoValido(75), 50);
  assert.equal(descuentoValido(-5), 0);
  assert.equal(descuentoValido(Number.NaN), 0);
  assert.equal(descuentoValido(12.345), 12.35);
});

test("con 0% el total es la suma de las líneas", () => {
  const lineas: LineaCombo[] = [
    {
      id: "a:base",
      producto: producto({ id: "a", precio_venta: 1000 }),
      cantidad: 1,
      base: true,
    },
  ];
  const total = totalCombo(lineas, 0);
  assert.equal(total.descuento, 0);
  assert.equal(total.total, 1000);
});

/* -------------------------------------------------------------------------- */
/* Líneas                                                                     */
/* -------------------------------------------------------------------------- */

test("lineasDesdeCombo usa el catálogo fresco, descarta faltantes y recorta stock", () => {
  const vigente = producto({ id: "a", nombre: "Aritos", precio_venta: 2000, stock_actual: 3 });
  const sinStock = producto({ id: "b", stock_actual: 0 });

  const lineas = lineasDesdeCombo(
    combo([
      { producto_id: "a", nombre: "Viejo", categoria: null, precio_venta: 1, stock_actual: 99, cantidad: 5 },
      { producto_id: "b", nombre: "Sin stock", categoria: null, precio_venta: 1, stock_actual: 0, cantidad: 1 },
      { producto_id: "no-existe", nombre: "Fantasma", categoria: null, precio_venta: 1, stock_actual: 1, cantidad: 1 },
    ]),
    [vigente, sinStock],
  );

  assert.equal(lineas.length, 1);
  assert.equal(lineas[0]?.producto.precio_venta, 2000);
  assert.equal(lineas[0]?.cantidad, 3); // recortado al stock
  assert.equal(lineas[0]?.base, true);
});

test("agregarExtra de un producto que ya es base crea una línea extra sin descuento", () => {
  const a = producto({ id: "a", stock_actual: 3 });
  const b = producto({ id: "b", stock_actual: 5 });

  let lineas: LineaCombo[] = [
    { id: "a:base", producto: a, cantidad: 1, base: true },
  ];

  // A11: sumar el mismo producto NO extiende el descuento: va como extra.
  lineas = agregarExtra(lineas, a);
  assert.equal(lineas.length, 2);
  assert.equal(lineas[0]?.base, true);
  assert.equal(lineas[0]?.cantidad, 1);
  assert.equal(lineas[1]?.base, false);
  assert.equal(lineas[1]?.cantidad, 1);

  // El total descuenta 1 unidad base y cobra la extra a lista.
  const total = totalCombo(lineas, 50);
  assert.equal(total.subtotalBase, a.precio_venta);
  assert.equal(total.descuento, a.precio_venta * 0.5);
  assert.equal(total.subtotalExtras, a.precio_venta);
  assert.equal(total.total, a.precio_venta * 0.5 + a.precio_venta);

  // Sumar de nuevo incrementa la línea extra (tope stock 3: 1 base + 2 extra).
  lineas = agregarExtra(lineas, a);
  assert.equal(lineas[1]?.cantidad, 2);
  lineas = agregarExtra(lineas, a);
  assert.equal(lineas[1]?.cantidad, 2); // tope
  assert.equal(lineas.length, 2);

  // Otro producto se suma como extra nuevo.
  lineas = agregarExtra(lineas, b);
  assert.equal(lineas.length, 3);
  assert.equal(lineas[2]?.base, false);

  const sinStock = producto({ id: "c", stock_actual: 0 });
  assert.equal(agregarExtra(lineas, sinStock).length, 3);
});

test("ajustar y quitar líneas por clave (base y extra conviven)", () => {
  const a = producto({ id: "a", stock_actual: 3 });
  const lineas: LineaCombo[] = [
    { id: "a:base", producto: a, cantidad: 1, base: true },
    { id: "a:extra", producto: a, cantidad: 1, base: false },
  ];

  // El tope de la extra es stock - base.
  assert.equal(ajustarLinea(lineas, "a:extra", 10)[1]?.cantidad, 2);
  assert.equal(ajustarLinea(lineas, "a:extra", 0)[1]?.cantidad, 1);
  assert.equal(ajustarLinea(lineas, "a:base", 10)[0]?.cantidad, 2);

  assert.deepEqual(
    quitarLinea(lineas, "a:extra").map((linea) => linea.id),
    ["a:base"],
  );
  assert.deepEqual(quitarLinea(lineas, "a:base").map((linea) => linea.id), [
    "a:extra",
  ]);
});

test("disponiblesParaAgregar incluye base con stock restante y excluye sin stock", () => {
  const a = producto({ id: "a", stock_actual: 2 });
  const b = producto({ id: "b" });
  const sinStock = producto({ id: "c", stock_actual: 0 });

  const disponibles = disponiblesParaAgregar(
    [{ id: "a:base", producto: a, cantidad: 1, base: true }],
    [a, b, sinStock],
  );
  // `a` sigue disponible porque le queda 1 unidad de stock para sumar como extra.
  assert.deepEqual(
    disponibles.map((fila) => fila.id),
    ["a", "b"],
  );

  const completo = disponiblesParaAgregar(
    [
      { id: "a:base", producto: a, cantidad: 1, base: true },
      { id: "a:extra", producto: a, cantidad: 1, base: false },
    ],
    [a, b],
  );
  assert.deepEqual(
    completo.map((fila) => fila.id),
    ["b"],
  );
});

/* -------------------------------------------------------------------------- */
/* Mensaje                                                                    */
/* -------------------------------------------------------------------------- */

test("mensajeCombo detalla base, extras, descuento y total", () => {
  const lineas: LineaCombo[] = [
    {
      id: "a:base",
      producto: producto({ id: "a", nombre: "Aritos", precio_venta: 10000 }),
      cantidad: 2,
      base: true,
    },
    {
      id: "b:extra",
      producto: producto({ id: "b", nombre: "Pulsera", precio_venta: 5000 }),
      cantidad: 1,
      base: false,
    },
  ];

  const mensaje = mensajeCombo({
    combo: { nombre: "Combo Verano", descuento_pct: 10 },
    lineas,
    negocio: { nombre_negocio: "Paula M Control" },
    vendedor: { nombre: "Lucía" },
    url: "https://app/catalogo/paula-m-control",
  });

  assert.match(mensaje, /^¡Hola Lucía!/);
  assert.match(mensaje, /Combo Verano/);
  assert.match(mensaje, /−10%/);
  assert.match(mensaje, /• 2 × Aritos — \$/);
  assert.match(mensaje, /• 1 × Pulsera — \$.*\(extra\)/);
  assert.match(mensaje, /Subtotal: \$/);
  assert.match(mensaje, /Descuento del combo: −\$/);
  assert.match(mensaje, /Total: \$/);
});

test("sin vendedor saluda al negocio y agrega la referencia interna", () => {
  const mensaje = mensajeCombo({
    combo: { nombre: "Combo Verano", descuento_pct: 0 },
    lineas: [
      { id: "a:base", producto: producto({ id: "a" }), cantidad: 1, base: true },
    ],
    negocio: { nombre_negocio: "Paula M Control" },
    referenciaInterna: "Lucía",
    url: "",
  });

  assert.match(mensaje, /^¡Hola Paula M Control!/);
  assert.match(mensaje, /Link de: Lucía/);
  assert.doesNotMatch(mensaje, /Descuento del combo/);
});

test("la foto del ítem del combo prioriza principal y galería", () => {
  assert.equal(
    fotoProductoCombo({ imagen_url: "https://x/principal.jpg" }),
    "https://x/principal.jpg",
  );
  assert.equal(
    fotoProductoCombo({
      imagen_url: null,
      imagenes: ["https://x/galeria.jpg"],
    }),
    "https://x/galeria.jpg",
  );
  assert.equal(fotoProductoCombo({ imagen_url: null, imagenes: [] }), null);
  assert.equal(fotoProductoCombo(null), null);
});

test("iniciales del ítem para el fallback cuadrado", () => {
  assert.equal(inicialesProductoCombo("Aritos de plata"), "AP");
  assert.equal(inicialesProductoCombo("Buzo"), "B");
  assert.equal(inicialesProductoCombo(""), "?");
});
