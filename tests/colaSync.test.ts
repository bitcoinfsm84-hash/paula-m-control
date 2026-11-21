import { test } from "node:test";
import assert from "node:assert/strict";

import {
  esHijaDeVenta,
  negocioDeLaHija,
  nivelDePush,
  ordenarColaParaPush,
} from "../src/lib/tenencia.ts";

/**
 * Fase 49 — orden y tenencia de la cola de sincronización.
 *
 * El bug que se corrige: al crear una venta, la cola encolaba primero los
 * `venta_items` y las `cuotas`, y la `venta` al final. Como la cola se leía
 * por clave primaria (UUID aleatorio), una cuota podía subir antes que su
 * venta y el trigger `mt_controlar_tenant` fallaba con 23514.
 */

interface ItemCola {
  id: string;
  table: string;
  created_at: string;
}

function item(id: string, table: string, created_at: string): ItemCola {
  return { id, table, created_at };
}

test("nivelDePush: padres antes que hijos", () => {
  // Nivel 0: sin dependencias.
  for (const tabla of ["clientes", "productos", "gastos", "cash_closures"]) {
    assert.equal(nivelDePush(tabla), 0, tabla);
  }
  assert.equal(nivelDePush("ventas"), 1);
  assert.equal(nivelDePush("venta_items"), 2);
  assert.equal(nivelDePush("cuotas"), 2);
  assert.equal(nivelDePush("pagos"), 3);
  // Una tabla desconocida no rompe el orden (va al primer nivel).
  assert.equal(nivelDePush("otra_cosa"), 0);
});

test("esHijaDeVenta marca solo las tablas que cuelgan de una venta", () => {
  assert.equal(esHijaDeVenta("venta_items"), true);
  assert.equal(esHijaDeVenta("cuotas"), true);
  assert.equal(esHijaDeVenta("pagos"), true);
  assert.equal(esHijaDeVenta("ventas"), false);
  assert.equal(esHijaDeVenta("gastos"), false);
  assert.equal(esHijaDeVenta("clientes"), false);
});

test("negocioDeLaHija devuelve el negocio del padre y nunca inventa", () => {
  assert.equal(negocioDeLaHija({ negocio_id: "neg-b" }), "neg-b");
  assert.equal(negocioDeLaHija({ negocio_id: "  neg-b  " }), "neg-b");
  assert.equal(negocioDeLaHija({ negocio_id: null }), null);
  assert.equal(negocioDeLaHija({ negocio_id: "   " }), null);
  assert.equal(negocioDeLaHija({}), null);
  assert.equal(negocioDeLaHija(null), null);
  assert.equal(negocioDeLaHija(undefined), null);
});

test("ordenarColaParaPush pone la venta antes que sus cuotas", () => {
  // Orden real del bug: items, cuotas y recién al final la venta.
  const cola = [
    item("item-1", "venta_items", "2026-11-20T10:00:00.000Z"),
    item("cuota-1", "cuotas", "2026-11-20T10:00:00.000Z"),
    item("cuota-2", "cuotas", "2026-11-20T10:00:00.000Z"),
    item("venta-1", "ventas", "2026-11-20T10:00:00.000Z"),
  ];

  const orden = ordenarColaParaPush(cola).map((fila) => fila.id);

  assert.ok(
    orden.indexOf("venta-1") < orden.indexOf("cuota-1"),
    "la venta sube antes que la cuota",
  );
  assert.ok(
    orden.indexOf("venta-1") < orden.indexOf("item-1"),
    "la venta sube antes que el ítem",
  );
  // Dentro del mismo nivel se ordena por created_at y desempata por id.
  assert.deepEqual(orden, ["venta-1", "cuota-1", "cuota-2", "item-1"]);
});

test("ordenarColaParaPush ordena por nivel completo", () => {
  const cola = [
    item("pago-1", "pagos", "2026-11-20T10:00:00.000Z"),
    item("cuota-1", "cuotas", "2026-11-20T10:00:01.000Z"),
    item("venta-1", "ventas", "2026-11-20T10:00:02.000Z"),
    item("cliente-1", "clientes", "2026-11-20T10:00:03.000Z"),
    item("gasto-1", "gastos", "2026-11-20T10:00:04.000Z"),
  ];

  assert.deepEqual(
    ordenarColaParaPush(cola).map((fila) => fila.id),
    ["cliente-1", "gasto-1", "venta-1", "cuota-1", "pago-1"],
  );
});

test("dentro del mismo nivel ordena por created_at y desempata por id", () => {
  const cola = [
    item("b", "ventas", "2026-11-20T10:00:02.000Z"),
    item("c", "ventas", "2026-11-20T10:00:01.000Z"),
    item("a", "ventas", "2026-11-20T10:00:02.000Z"),
  ];

  assert.deepEqual(
    ordenarColaParaPush(cola).map((fila) => fila.id),
    ["c", "a", "b"],
  );
});

test("ordenarColaParaPush no muta la lista original", () => {
  const cola = [
    item("cuota-1", "cuotas", "2026-11-20T10:00:00.000Z"),
    item("venta-1", "ventas", "2026-11-20T10:00:00.000Z"),
  ];
  const copia = [...cola];

  ordenarColaParaPush(cola);

  assert.deepEqual(cola, copia);
});
