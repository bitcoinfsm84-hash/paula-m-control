import { test } from "node:test";
import assert from "node:assert/strict";

import {
  informeTenenciaVacio,
  parseInformeTenencia,
  resumenTenencia,
  tenenciaDeRevendedora,
  validarDevolucionTenencia,
  validarEntregaTenencia,
} from "../src/lib/tenenciaStock.ts";

/**
 * Tenencia por revendedora (Fase 92): normalización del informe y validaciones
 * de entrega/devolución. Sin Supabase.
 */

const RESPUESTA = {
  ok: true,
  negocio_id: "negocio-1",
  revendedoras: [
    { id: "rev-1", nombre: "Ana" },
    { id: "rev-2", nombre: "Bea" },
  ],
  productos: [
    {
      id: "prod-1",
      nombre: "Perfume vainilla",
      stock_total: 10,
      en_mano: 5,
      disponible: 5,
      revendedoras: [
        { revendedor_id: "rev-1", nombre: "Ana", cantidad: 2 },
        { revendedor_id: "rev-2", nombre: "Bea", cantidad: 3 },
      ],
    },
    {
      id: "prod-2",
      nombre: "Crema",
      stock_total: 2,
      en_mano: 3,
      disponible: -1,
      revendedoras: [{ revendedor_id: "rev-1", nombre: "Ana", cantidad: 3 }],
    },
  ],
};

test("parseInformeTenencia normaliza el informe de la RPC", () => {
  const informe = parseInformeTenencia(RESPUESTA);
  assert.ok(informe);
  assert.equal(informe.negocioId, "negocio-1");
  assert.equal(informe.revendedoras.length, 2);
  assert.equal(informe.productos.length, 2);
  assert.equal(informe.productos[0]?.stockTotal, 10);
  assert.equal(informe.productos[0]?.enMano, 5);
  assert.equal(informe.productos[0]?.disponible, 5);
  assert.equal(informe.productos[0]?.revendedoras[0]?.cantidad, 2);
  assert.equal(informe.productos[1]?.disponible, -1);
});

test("parseInformeTenencia tolera basura y errores", () => {
  assert.equal(parseInformeTenencia(null), null);
  assert.equal(parseInformeTenencia(undefined), null);
  assert.equal(parseInformeTenencia("texto"), null);
  assert.equal(parseInformeTenencia({ ok: false }), null);
  const sinProductos = parseInformeTenencia({ ok: true, productos: "no" });
  assert.ok(sinProductos);
  assert.deepEqual(sinProductos?.productos, []);

  const vacio = informeTenenciaVacio();
  assert.deepEqual(vacio.productos, []);
  assert.equal(vacio.negocioId, null);
});

test("resumenTenencia suma unidades y detecta negativos", () => {
  const informe = parseInformeTenencia(RESPUESTA);
  assert.ok(informe);
  const resumen = resumenTenencia(informe);
  assert.equal(resumen.productos, 2);
  assert.equal(resumen.conTenencia, 2);
  assert.equal(resumen.unidadesEnMano, 8);
  assert.equal(resumen.unidadesDisponibles, 4);
  assert.equal(resumen.conDisponibleNegativo, 1);
  assert.equal(resumen.conSaldoNegativo, 0);
});

test("tenenciaDeRevendedora devuelve 0 si no tiene unidades", () => {
  const informe = parseInformeTenencia(RESPUESTA);
  assert.ok(informe);
  const producto = informe.productos[0]!;
  assert.equal(tenenciaDeRevendedora(producto, "rev-1"), 2);
  assert.equal(tenenciaDeRevendedora(producto, "rev-2"), 3);
  assert.equal(tenenciaDeRevendedora(producto, "rev-3"), 0);
  assert.equal(tenenciaDeRevendedora(producto, null), 0);
});

test("validarEntregaTenencia respeta el disponible", () => {
  assert.equal(validarEntregaTenencia(5, 5), null);
  assert.match(String(validarEntregaTenencia(6, 5)), /disponibles/);
  assert.match(String(validarEntregaTenencia(0, 5)), /mayor a 0/);
  assert.match(String(validarEntregaTenencia(2, 0)), /disponibles/);
});

test("validarDevolucionTenencia respeta lo que tiene en mano", () => {
  assert.equal(validarDevolucionTenencia(2, 2), null);
  assert.match(String(validarDevolucionTenencia(3, 2)), /en mano/);
  assert.match(String(validarDevolucionTenencia(-1, 2)), /mayor a 0/);
  assert.match(String(validarDevolucionTenencia(1, -2)), /en mano/);
});
