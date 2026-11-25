import { test } from "node:test";
import assert from "node:assert/strict";

import {
  agruparDevoluciones,
  cantidadDevuelta,
  entradasDevolucion,
  esDevolucionTotal,
  itemsDevolvibles,
  totalNetoVenta,
  validarDevolucion,
  ventaSinEfecto,
} from "../src/lib/devoluciones.ts";
import type {
  DevolucionItemVenta,
  Venta,
  VentaItem,
} from "../src/types/models.ts";

/**
 * Devoluciones trazables (Fase 90): validaciones, topes por item, estado total
 * y neto de la venta. Sin red ni Supabase.
 */

const VENTA: Venta = {
  id: "venta-1",
  user_id: "user-1",
  negocio_id: "negocio-1",
  cliente_id: "cliente-1",
  fecha: "2026-11-01",
  total: 30_000,
  tipo_pago: "credito",
  frecuencia_cuotas: "mensual",
  cantidad_cuotas: 3,
  estado: "activa",
  notas: null,
  devolucion_items: [],
  devuelto_total: 0,
  devolucion_total: false,
  created_at: "2026-11-01T12:00:00.000Z",
};

const ITEMS: VentaItem[] = [
  {
    id: "item-1",
    user_id: "user-1",
    venta_id: VENTA.id,
    producto_id: "prod-1",
    nombre_producto: "Perfume vainilla",
    cantidad: 2,
    precio_unitario: 10_000,
    subtotal: 20_000,
    created_at: "2026-11-01T12:00:00.000Z",
  },
  {
    id: "item-2",
    user_id: "user-1",
    venta_id: VENTA.id,
    producto_id: "prod-2",
    nombre_producto: "Crema",
    cantidad: 1,
    precio_unitario: 10_000,
    subtotal: 10_000,
    created_at: "2026-11-01T12:00:00.000Z",
  },
];

function entrada(
  ventaItemId: string,
  cantidad: number,
  extra: Partial<DevolucionItemVenta> = {},
): DevolucionItemVenta {
  return {
    clave: "clave-1",
    fecha: "2026-11-05T10:00:00.000Z",
    autor: "user-1",
    motivo: "Cliente devolvió",
    venta_item_id: ventaItemId,
    producto_id: null,
    cantidad,
    subtotal: cantidad * 10_000,
    ...extra,
  };
}

test("itemsDevolvibles calcula vendido, devuelto y disponible", () => {
  const conParcial: Venta = {
    ...VENTA,
    devolucion_items: [entrada("item-1", 1)],
    devuelto_total: 10_000,
  };
  const items = itemsDevolvibles(conParcial, ITEMS);
  assert.equal(items[0]?.cantidadVendida, 2);
  assert.equal(items[0]?.cantidadDevuelta, 1);
  assert.equal(items[0]?.cantidadDisponible, 1);
  assert.equal(items[1]?.cantidadDisponible, 1);
  assert.equal(cantidadDevuelta(conParcial, "item-1"), 1);
});

test("validarDevolucion exige motivo y al menos una unidad", () => {
  assert.equal(
    validarDevolucion({
      venta: VENTA,
      ventaItems: ITEMS,
      items: [{ ventaItemId: "item-1", cantidad: 1 }],
      motivo: "xy",
    }).ok,
    false,
  );

  const sinItems = validarDevolucion({
    venta: VENTA,
    ventaItems: ITEMS,
    items: [],
    motivo: "Cliente devolvió",
  });
  assert.equal(sinItems.ok, false);
  assert.match(String(sinItems.ok === false ? sinItems.error : ""), /al menos/);
});

test("validarDevolucion respeta el tope y no permite repetidos", () => {
  const excedida = validarDevolucion({
    venta: VENTA,
    ventaItems: ITEMS,
    items: [{ ventaItemId: "item-1", cantidad: 3 }],
    motivo: "Cliente devolvió",
  });
  assert.equal(excedida.ok, false);
  assert.match(
    String(excedida.ok === false ? excedida.error : ""),
    /más de 2/,
  );

  const repetido = validarDevolucion({
    venta: VENTA,
    ventaItems: ITEMS,
    items: [
      { ventaItemId: "item-1", cantidad: 1 },
      { ventaItemId: "item-1", cantidad: 1 },
    ],
    motivo: "Cliente devolvió",
  });
  assert.equal(repetido.ok, false);

  const ok = validarDevolucion({
    venta: VENTA,
    ventaItems: ITEMS,
    items: [
      { ventaItemId: "item-1", cantidad: 1 },
      { ventaItemId: "item-2", cantidad: 1 },
    ],
    motivo: "  Cliente devolvió  ",
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.motivo, "Cliente devolvió");
    assert.equal(ok.items.length, 2);
  }
});

test("una venta cancelada o devuelta no admite otra devolución", () => {
  const devuelta: Venta = { ...VENTA, estado: "devuelta" };
  const resultado = validarDevolucion({
    venta: devuelta,
    ventaItems: ITEMS,
    items: [{ ventaItemId: "item-1", cantidad: 1 }],
    motivo: "Cliente devolvió",
  });
  assert.equal(resultado.ok, false);
  assert.equal(ventaSinEfecto(devuelta), true);
  assert.equal(ventaSinEfecto(VENTA), false);
});

test("totalNetoVenta descuenta lo devuelto y no baja de cero", () => {
  assert.equal(totalNetoVenta(VENTA), 30_000);
  assert.equal(totalNetoVenta({ ...VENTA, devuelto_total: 10_000 }), 20_000);
  assert.equal(totalNetoVenta({ ...VENTA, devuelto_total: 99_000 }), 0);
});

test("esDevolucionTotal reconoce el flag o el estado", () => {
  assert.equal(esDevolucionTotal(VENTA), false);
  assert.equal(esDevolucionTotal({ ...VENTA, devolucion_total: true }), true);
  assert.equal(esDevolucionTotal({ ...VENTA, estado: "devuelta" }), true);
});

test("agruparDevoluciones agrupa por clave y suma cantidades", () => {
  const venta: Venta = {
    ...VENTA,
    devolucion_items: [
      entrada("item-1", 1),
      entrada("item-2", 1),
      entrada("item-1", 1, { clave: "clave-2", fecha: "2026-11-06T10:00:00.000Z" }),
    ],
    devuelto_total: 30_000,
    devolucion_total: true,
    estado: "devuelta",
  };
  const grupos = agruparDevoluciones(venta);
  assert.equal(grupos.length, 2);
  assert.equal(grupos[0]?.clave, "clave-2");
  assert.equal(grupos[1]?.clave, "clave-1");
  assert.equal(grupos[1]?.cantidad, 2);
  assert.equal(grupos[1]?.subtotal, 20_000);
  assert.equal(entradasDevolucion(venta).length, 3);
});
