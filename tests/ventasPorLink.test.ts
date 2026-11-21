import { test } from "node:test";
import assert from "node:assert/strict";

import {
  agruparVentasPorLink,
  resumenVentasPorLink,
  type MiembroLink,
} from "../src/lib/ventasPorLink.ts";

/**
 * Fase 55 — reporte interno "Ventas por link".
 *
 * Sólo agrupa y ordena: no calcula comisiones.
 */

const EMPLEADA = "22222222-2222-2222-2222-222222222222";
const REVENDEDORA = "33333333-3333-3333-3333-333333333333";

const MIEMBROS: MiembroLink[] = [
  { usuarioId: EMPLEADA, nombre: "Lucía", rol: "empleado" },
  { usuarioId: REVENDEDORA, nombre: "Sofía", rol: "revendedor" },
];

test("agrupa por link y suma cantidad y total", () => {
  const filas = agruparVentasPorLink(
    [
      { origen_ref: EMPLEADA, total: 1000, fecha: "2026-11-01" },
      { origen_ref: EMPLEADA, total: 500, fecha: "2026-11-05" },
      { origen_ref: REVENDEDORA, total: 2000, fecha: "2026-11-03" },
    ],
    MIEMBROS,
  );

  assert.deepEqual(filas, [
    {
      ref: REVENDEDORA,
      nombre: "Sofía",
      rol: "revendedor",
      cantidad: 1,
      total: 2000,
      ultimaFecha: "2026-11-03",
      cargadoPor: null,
      cargadoPorNombre: null,
    },
    {
      ref: EMPLEADA,
      nombre: "Lucía",
      rol: "empleado",
      cantidad: 2,
      total: 1500,
      ultimaFecha: "2026-11-05",
      cargadoPor: null,
      cargadoPorNombre: null,
    },
  ]);
});

test("muestra quién cargó la venta más reciente (Cargó)", () => {
  const filas = agruparVentasPorLink(
    [
      {
        origen_ref: EMPLEADA,
        total: 1000,
        fecha: "2026-11-01",
        creado_por: EMPLEADA,
      },
      {
        origen_ref: EMPLEADA,
        total: 2000,
        fecha: "2026-11-06",
        creado_por: REVENDEDORA,
      },
    ],
    MIEMBROS,
  );

  assert.equal(filas[0]?.cargadoPor, REVENDEDORA);
  assert.equal(filas[0]?.cargadoPorNombre, "Sofía");
});

test("ignora ventas sin link y canceladas", () => {
  const filas = agruparVentasPorLink(
    [
      { origen_ref: null, total: 999, fecha: "2026-11-01" },
      { origen_ref: "", total: 999, fecha: "2026-11-01" },
      { origen_ref: EMPLEADA, total: 999, fecha: "2026-11-01", estado: "cancelada" },
      { origen_ref: EMPLEADA, total: 100, fecha: "2026-11-02", estado: "activa" },
    ],
    MIEMBROS,
  );

  assert.equal(filas.length, 1);
  assert.equal(filas[0]?.total, 100);
});

test("un link de alguien que ya no está en el equipo no rompe el reporte", () => {
  const filas = agruparVentasPorLink(
    [{ origen_ref: "99999999-9999-9999-9999-999999999999", total: 300, fecha: "2026-11-04" }],
    MIEMBROS,
  );

  assert.equal(filas.length, 1);
  assert.equal(filas[0]?.nombre, null);
  assert.equal(filas[0]?.rol, null);
  assert.equal(filas[0]?.total, 300);
});

test("totales inválidos no rompen y se redondean a centavos", () => {
  const filas = agruparVentasPorLink(
    [
      { origen_ref: EMPLEADA, total: Number.NaN, fecha: "2026-11-01" },
      { origen_ref: EMPLEADA, total: 100.005, fecha: "2026-11-02" },
    ],
    MIEMBROS,
  );

  assert.equal(filas[0]?.total, 100.01);
  assert.equal(filas[0]?.cantidad, 2);
});

test("resumenVentasPorLink suma el reporte", () => {
  const filas = agruparVentasPorLink(
    [
      { origen_ref: EMPLEADA, total: 1000, fecha: "2026-11-01" },
      { origen_ref: EMPLEADA, total: 500, fecha: "2026-11-05" },
      { origen_ref: REVENDEDORA, total: 2000, fecha: "2026-11-03" },
    ],
    MIEMBROS,
  );

  assert.deepEqual(resumenVentasPorLink(filas), {
    cantidad: 3,
    total: 3500,
    miembros: 2,
  });
  assert.deepEqual(resumenVentasPorLink([]), {
    cantidad: 0,
    total: 0,
    miembros: 0,
  });
});
