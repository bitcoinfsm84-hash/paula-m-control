import { test } from "node:test";
import assert from "node:assert/strict";

import {
  CATEGORIAS_GASTO,
  MEDIOS_GASTO,
  esMedioGasto,
  gastosDelDia,
  gastosDelMes,
  totalesGastos,
  totalesPorCategoria,
  utilidadDelMes,
  validarGasto,
} from "../src/lib/gastos.ts";
import type { Gasto } from "../src/types/models.ts";

/**
 * Fase 47 — egresos / pagos a proveedores.
 *
 * Se testean las reglas puras: validación del formulario, totales por día/mes,
 * desglose por categoría y utilidad. La UI y la caja consumen estas funciones.
 */

const HOY = "2026-11-20";

function gasto(extra: Partial<Gasto> = {}): Gasto {
  return {
    id: "g-1",
    user_id: "u-1",
    negocio_id: "n-1",
    proveedor: "Textiles Sur",
    categoria: "insumos",
    monto: 1000,
    medio: "efectivo",
    fecha: HOY,
    notas: null,
    activo: true,
    created_at: `${HOY}T10:00:00.000Z`,
    updated_at: `${HOY}T10:00:00.000Z`,
    ...extra,
  };
}

/* -------------------------------------------------------------------------- */
/* Validación                                                                 */
/* -------------------------------------------------------------------------- */

test("validarGasto normaliza el formulario", () => {
  const resultado = validarGasto(
    {
      proveedor: "  Textiles Sur  ",
      categoria: "",
      monto: 1500.555,
      medio: "efectivo",
      fecha: HOY,
      notas: "  tela  ",
    },
    { hoy: HOY },
  );

  assert.equal(resultado.ok, true);
  if (!resultado.ok) return;
  assert.equal(resultado.gasto.proveedor, "Textiles Sur");
  assert.equal(resultado.gasto.categoria, "insumos");
  assert.equal(resultado.gasto.monto, 1500.56);
  assert.equal(resultado.gasto.notas, "tela");
  assert.equal(resultado.gasto.fecha, HOY);
});

test("validarGasto rechaza datos inválidos", () => {
  const base = {
    proveedor: "Proveedor",
    categoria: "insumos",
    monto: 100,
    medio: "efectivo" as const,
    fecha: HOY,
    notas: "",
  };

  const casos: Array<[Partial<typeof base>, RegExp]> = [
    [{ proveedor: "   " }, /proveedor/i],
    [{ proveedor: "x".repeat(81) }, /80/],
    [{ monto: 0 }, /mayor a cero/i],
    [{ monto: -50 }, /mayor a cero/i],
    [{ monto: Number.NaN }, /mayor a cero/i],
    [{ fecha: "20/11/2026" }, /fecha/i],
    [{ fecha: "2026-02-31" }, /fecha/i],
    [{ fecha: "2030-01-01" }, /futura/i],
    [{ medio: "cheque" as never }, /medio/i],
    [{ categoria: "x".repeat(41) }, /40/],
    [{ notas: "x".repeat(501) }, /500/],
  ];

  for (const [extra, patron] of casos) {
    const resultado = validarGasto({ ...base, ...extra }, { hoy: HOY });
    assert.equal(resultado.ok, false, JSON.stringify(extra));
    if (resultado.ok) continue;
    assert.match(resultado.error, patron);
  }

  // Hoy sí se permite (no es futuro).
  assert.equal(
    validarGasto({ ...base, fecha: HOY }, { hoy: HOY }).ok,
    true,
  );
});

test("esMedioGasto acepta solo los medios del sistema", () => {
  assert.equal(esMedioGasto("efectivo"), true);
  assert.equal(esMedioGasto("transferencia"), true);
  assert.equal(esMedioGasto("otro"), true);
  assert.equal(esMedioGasto("cheque"), false);
  assert.equal(esMedioGasto(null), false);
  assert.equal(MEDIOS_GASTO.length, 3);
  assert.ok(CATEGORIAS_GASTO.includes("insumos"));
});

/* -------------------------------------------------------------------------- */
/* Totales                                                                    */
/* -------------------------------------------------------------------------- */

test("totalesGastos suma por medio e ignora anulados", () => {
  const totales = totalesGastos([
    gasto({ id: "1", monto: 1000, medio: "efectivo" }),
    gasto({ id: "2", monto: 500, medio: "transferencia" }),
    gasto({ id: "3", monto: 250, medio: "otro" }),
    gasto({ id: "4", monto: 999, medio: "efectivo", activo: false }),
  ]);

  assert.deepEqual(totales, {
    total: 1750,
    efectivo: 1000,
    transferencia: 500,
    otro: 250,
    cantidad: 3,
  });
});

test("totalesGastos ignora montos inválidos", () => {
  const totales = totalesGastos([
    gasto({ id: "1", monto: Number.NaN }),
    gasto({ id: "2", monto: -10 }),
    gasto({ id: "3", monto: 0 }),
    gasto({ id: "4", monto: 100 }),
  ]);
  assert.equal(totales.total, 100);
  assert.equal(totales.cantidad, 1);
});

test("gastosDelDia y gastosDelMes filtran por fecha", () => {
  const lista = [
    gasto({ id: "1", fecha: "2026-11-20", monto: 100 }),
    gasto({ id: "2", fecha: "2026-11-20", monto: 50 }),
    gasto({ id: "3", fecha: "2026-11-19", monto: 70 }),
    gasto({ id: "4", fecha: "2026-10-31", monto: 30 }),
  ];

  const dia = gastosDelDia(lista, "2026-11-20");
  assert.equal(dia.total, 150);
  assert.equal(dia.efectivo, 150);

  assert.equal(gastosDelMes(lista, "2026-11").length, 3);
  assert.equal(gastosDelMes(lista, "2026-10").length, 1);
  assert.equal(gastosDelMes(lista, "2026-12").length, 0);
});

test("totalesPorCategoria ordena de mayor a menor y agrupa", () => {
  const filas = totalesPorCategoria([
    gasto({ id: "1", categoria: "insumos", monto: 100 }),
    gasto({ id: "2", categoria: "insumos", monto: 100 }),
    gasto({ id: "3", categoria: "envíos", monto: 500 }),
    gasto({ id: "4", categoria: "  ", monto: 50 }),
    gasto({ id: "5", categoria: "insumos", monto: 900, activo: false }),
  ]);

  assert.deepEqual(filas, [
    { categoria: "envíos", total: 500, cantidad: 1 },
    { categoria: "insumos", total: 200, cantidad: 2 },
    { categoria: "otros", total: 50, cantidad: 1 },
  ]);
});

test("utilidadDelMes resta egresos y admite negativos", () => {
  assert.equal(utilidadDelMes(10000, 4000), 6000);
  assert.equal(utilidadDelMes(1000, 2500), -1500);
  assert.equal(utilidadDelMes(0, 0), 0);
  // Redondeo a centavos.
  assert.equal(utilidadDelMes(10.005, 0.005), 10);
  // Valores inválidos no producen NaN.
  assert.equal(utilidadDelMes(Number.NaN, Number.NaN), 0);
});
