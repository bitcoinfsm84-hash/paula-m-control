import { test } from "node:test";
import assert from "node:assert/strict";

import {
  calendarioEstacional,
  ocasionActiva,
  productosDeOcasion,
  productosParaOcasion,
} from "../src/lib/calendarioEstacional.ts";
import type { ProductoCatalogo } from "../src/lib/catalogo.ts";

function producto(extra: Partial<ProductoCatalogo>): ProductoCatalogo {
  return {
    id: "p",
    nombre: "Producto",
    categoria: "Accesorios",
    descripcion: null,
    precio_venta: 1000,
    stock_actual: 5,
    imagen_url: null,
    ...extra,
  };
}

test("calcula las fechas fijas y móviles de 2026", () => {
  const eventos = calendarioEstacional(2026);
  const porId = Object.fromEntries(eventos.map((evento) => [evento.id, evento.fecha]));

  assert.equal(porId["dia-madre"], "2026-10-18");
  assert.equal(porId["dia-padre"], "2026-06-21");
  assert.equal(porId["dia-nino"], "2026-08-16");
  assert.equal(porId["fin-de-anio"], "2026-12-31");
  assert.equal(porId.navidad, "2026-12-25");
  assert.equal(porId.reyes, "2026-01-06");
});

test("la ventana de 40 días se abre y cierra en los límites", () => {
  // Madre: 18/10/2026; inicio 08/09.
  assert.equal(ocasionActiva("2026-09-07")?.id ?? null, null);
  assert.equal(ocasionActiva("2026-09-08")?.id, "dia-madre");
  assert.equal(ocasionActiva("2026-10-18")?.id, "dia-madre");
  assert.equal(ocasionActiva("2026-10-19"), null);

  // Navidad: 25/12; inicio 15/11.
  assert.equal(ocasionActiva("2026-11-14"), null);
  assert.equal(ocasionActiva("2026-11-15")?.id, "navidad");
  assert.equal(ocasionActiva("2026-11-22")?.id, "navidad");
  assert.equal(ocasionActiva("2026-12-25")?.id, "navidad");
  assert.equal(ocasionActiva("2026-12-26")?.id, "fin-de-anio");
  assert.equal(ocasionActiva("2027-01-01")?.id, "reyes");
  assert.equal(ocasionActiva("2027-01-07"), null);
});

test("Navidad, fin de año y Reyes se ordenan por cercanía", () => {
  assert.equal(ocasionActiva("2026-11-22")?.etiqueta, "Navidad");
  assert.equal(ocasionActiva("2026-12-26")?.etiqueta, "Fin de año");
  assert.equal(ocasionActiva("2027-01-01")?.etiqueta, "Reyes Magos");
});

test("la ventana es configurable y el fallback queda limpio", () => {
  assert.equal(ocasionActiva("2026-09-01", 30), null);
  assert.equal(ocasionActiva("2026-09-01", 60)?.id, "dia-madre");
  assert.equal(ocasionActiva("2026-05-01"), null);
});

test("productos para la ocasión respetan stock, actual y exclusiones", () => {
  const ocasion = ocasionActiva("2026-10-01");
  assert.equal(ocasion?.id, "dia-madre");

  const productos = [
    producto({ id: "actual", categoria: "Accesorios" }),
    producto({ id: "perfume", categoria: "Perfumes", etiquetas: ["regalo"] }),
    producto({ id: "sin-stock", categoria: "Perfumes", stock_actual: 0 }),
    producto({ id: "otro", categoria: "Herramientas" }),
  ];

  const resultado = productosParaOcasion(productos, ocasion, "actual", 3);
  const ids = resultado.map((fila) => fila.id);
  assert.equal(ids.includes("actual"), false);
  assert.equal(ids.includes("sin-stock"), false);
  assert.ok(ids.includes("perfume"));
});

test("sin ocasión o sin productos afines devuelve un bloque vacío", () => {
  assert.deepEqual(productosParaOcasion([], null), []);
  assert.deepEqual(
    productosParaOcasion(
      [producto({ id: "herramienta", categoria: "Herramientas" })],
      ocasionActiva("2026-12-01"),
    ),
    [],
  );
});

test("Ver todos devuelve la ocasión completa, sin el tope de la ficha", () => {
  const ocasion = ocasionActiva("2026-11-22");
  assert.equal(ocasion?.id, "navidad");
  const productos = Array.from({ length: 7 }, (_, indice) =>
    producto({
      id: `perfume-${indice}`,
      nombre: `Perfume ${indice}`,
      categoria: "Perfumes",
    }),
  );
  const todos = productosDeOcasion(productos, ocasion);
  assert.equal(todos.length, 7);
  assert.ok(todos.every((fila) => fila.categoria === "Perfumes"));
});
