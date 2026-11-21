import { test } from "node:test";
import assert from "node:assert/strict";

import {
  CATEGORIAS_GASTO,
  MEDIOS_GASTO,
  claveProveedor,
  esMedioGasto,
  filtrarGastos,
  gastosDelDia,
  gastosDelMes,
  normalizarProveedor,
  ordenarGastos,
  proveedoresSugeridos,
  sugerenciaProveedor,
  totalesGastos,
  totalesPorCategoria,
  totalesPorProveedor,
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

/* -------------------------------------------------------------------------- */
/* Fase 48 — proveedores: normalización, sugerencias y orden                  */
/* -------------------------------------------------------------------------- */

test("normalizarProveedor conserva mayúsculas y colapsa espacios", () => {
  assert.equal(normalizarProveedor("  Textiles   Sur  "), "Textiles Sur");
  assert.equal(normalizarProveedor("Diseño Ñandú"), "Diseño Ñandú");
  assert.equal(normalizarProveedor(null), "");
  assert.equal(normalizarProveedor("   "), "");
});

test("claveProveedor unifica mayúsculas, espacios y acentos", () => {
  for (const variante of [
    "Textiles Sur",
    "textiles sur",
    "  TEXTILES   SUR ",
    "Téxtiles Sür",
  ]) {
    assert.equal(claveProveedor(variante), "textiles sur", variante);
  }
  assert.equal(claveProveedor(""), "");
});

test("proveedoresSugeridos deduplica, ordena por uso y limita", () => {
  const gastos = [
    gasto({ id: "1", proveedor: "Textiles Sur", fecha: "2026-11-10" }),
    gasto({ id: "2", proveedor: "Textiles Sur", fecha: "2026-11-12" }),
    // Variante: misma clave, se muestra la más reciente.
    gasto({ id: "3", proveedor: "textiles  sur", fecha: "2026-11-15" }),
    gasto({ id: "4", proveedor: "Insumos Pepe", fecha: "2026-11-01" }),
    gasto({ id: "5", proveedor: "Anulado SA", fecha: "2026-11-02", activo: false }),
    gasto({ id: "6", proveedor: "   ", fecha: "2026-11-03" }),
  ];

  const sugeridos = proveedoresSugeridos(gastos);
  assert.deepEqual(sugeridos, ["textiles sur", "Insumos Pepe"]);

  // Límite.
  assert.deepEqual(proveedoresSugeridos(gastos, 1), ["textiles sur"]);
  // Lista vacía.
  assert.deepEqual(proveedoresSugeridos([]), []);
});

test("sugerenciaProveedor ofrece el nombre canónico solo si hace falta", () => {
  const gastos = [
    gasto({ id: "1", proveedor: "Textiles Sur", fecha: "2026-11-10" }),
  ];

  // Variante por mayúsculas/espacios → sugiere el canónico.
  assert.equal(sugerenciaProveedor("textiles  sur", gastos), "Textiles Sur");
  assert.equal(sugerenciaProveedor("TEXTILES SUR", gastos), "Textiles Sur");

  // Idéntico o nuevo → no sugiere nada.
  assert.equal(sugerenciaProveedor("Textiles Sur", gastos), null);
  assert.equal(sugerenciaProveedor("Proveedor Nuevo", gastos), null);
  assert.equal(sugerenciaProveedor("   ", gastos), null);
});

test("totalesPorProveedor agrupa variantes y calcula porcentaje", () => {
  const filas = totalesPorProveedor([
    gasto({ id: "1", proveedor: "Textiles Sur", monto: 500, fecha: "2026-11-01" }),
    gasto({ id: "2", proveedor: "textiles sur", monto: 100, fecha: "2026-11-05" }),
    gasto({ id: "3", proveedor: "Insumos Pepe", monto: 400, fecha: "2026-11-03" }),
    gasto({ id: "4", proveedor: "Anulado SA", monto: 999, activo: false }),
  ]);

  assert.deepEqual(filas, [
    { proveedor: "textiles sur", total: 600, cantidad: 2, porcentaje: 60 },
    { proveedor: "Insumos Pepe", total: 400, cantidad: 1, porcentaje: 40 },
  ]);

  assert.deepEqual(totalesPorProveedor([]), []);
});

test("filtrarGastos busca sin acentos y filtra por medio/categoría", () => {
  const lista = [
    gasto({ id: "1", proveedor: "Textiles Sur", categoria: "Insumos", medio: "efectivo" }),
    gasto({ id: "2", proveedor: "Diseño Ñandú", categoria: "Insumos", medio: "transferencia" }),
    gasto({ id: "3", proveedor: "Fletes", categoria: "envíos", medio: "efectivo" }),
    gasto({ id: "4", proveedor: "Anulado", categoria: "Insumos", activo: false }),
  ];

  assert.deepEqual(
    filtrarGastos(lista, { texto: "nandu" }).map((g) => g.id),
    ["2"],
  );
  assert.deepEqual(
    filtrarGastos(lista, { medio: "efectivo" }).map((g) => g.id),
    ["1", "3"],
  );
  assert.deepEqual(
    filtrarGastos(lista, { categoria: "insumos" }).map((g) => g.id),
    ["1", "2"],
  );
  // Combinado.
  assert.deepEqual(
    filtrarGastos(lista, { categoria: "Insumos", medio: "transferencia" }).map((g) => g.id),
    ["2"],
  );
  // "todas"/"todos" no filtra.
  assert.equal(filtrarGastos(lista, { categoria: "todas", medio: "todos" }).length, 3);
});

test("ordenarGastos no muta y respeta los 3 criterios", () => {
  const lista = [
    gasto({ id: "a", proveedor: "Zeta", monto: 100, fecha: "2026-11-01" }),
    gasto({ id: "b", proveedor: "alfa", monto: 900, fecha: "2026-11-03" }),
    gasto({ id: "c", proveedor: "Beta", monto: 500, fecha: "2026-11-02" }),
  ];
  const original = [...lista];

  assert.deepEqual(
    ordenarGastos(lista, "fecha").map((g) => g.id),
    ["b", "c", "a"],
  );
  assert.deepEqual(
    ordenarGastos(lista, "monto").map((g) => g.id),
    ["b", "c", "a"],
  );
  assert.deepEqual(
    ordenarGastos(lista, "proveedor").map((g) => g.proveedor),
    ["alfa", "Beta", "Zeta"],
  );
  assert.deepEqual(lista, original);
});
