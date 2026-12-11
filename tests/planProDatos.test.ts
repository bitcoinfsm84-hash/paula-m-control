import { test } from "node:test";
import assert from "node:assert/strict";

import {
  PRECIO_ESTANDAR_PRO,
  diasGarantia,
  etiquetaTramo,
  garantiaVencida,
  parsePlanPro,
  puedePedirGarantia,
  precioMostrado,
} from "../src/lib/planProDatos.ts";

/**
 * Contrato del plan Pro del comercio: cupo, tramo, precio pactado y garantía.
 * Fechas fijas para que el test no dependa del reloj.
 */

const AHORA = new Date("2026-12-20T00:00:00.000Z");

function filaBase(extra: Record<string, unknown> = {}) {
  return {
    negocio_id: "negocio-1",
    cupo_numero: 27,
    tramo: 2,
    precio_pactado_ars: "20000",
    precio_pactado_hasta: "2027-12-01T00:00:00.000Z",
    precio_origen: "escalonado",
    garantia_hasta: "2026-12-31T00:00:00.000Z",
    garantia_estado: "vigente",
    cancelado_en: null,
    fecha_inicio: "2026-12-11T00:00:00.000Z",
    fecha_visible_hasta: "2027-01-10T00:00:00.000Z",
    fecha_vencimiento: "2027-01-20T00:00:00.000Z",
    es_lifetime: false,
    negocios: [{ slug: "mi-comercio" }],
    ...extra,
  };
}

test("parsea cupo, tramo, precio pactado y slug embebido", () => {
  const datos = parsePlanPro(filaBase(), AHORA);
  assert.ok(datos);
  if (!datos) return;

  assert.equal(datos.negocioId, "negocio-1");
  assert.equal(datos.slug, "mi-comercio");
  assert.equal(datos.cupoNumero, 27);
  assert.equal(datos.tramo, 2);
  assert.equal(datos.tramoEtiqueta, "Crecimiento 21–40");
  assert.equal(datos.precioPactadoArs, 20000);
  assert.equal(datos.precioEstandarArs, PRECIO_ESTANDAR_PRO);
  assert.equal(datos.origen, "escalonado");
  assert.equal(datos.fechaInicio, "2026-12-11T00:00:00.000Z");
  assert.equal(datos.estadoCobro, "al_dia");
  assert.equal(puedePedirGarantia(datos, AHORA), true);
  assert.equal(garantiaVencida(datos, AHORA), false);
});

test("calcula los días de garantía y su vencimiento", () => {
  const datos = parsePlanPro(filaBase(), AHORA);
  assert.ok(datos);
  if (!datos) return;

  assert.equal(diasGarantia(datos.garantiaHasta, AHORA), 11);
  assert.equal(diasGarantia(null, AHORA), 0);

  const vencida = parsePlanPro(
    filaBase({ garantia_hasta: "2026-12-01T00:00:00.000Z" }),
    AHORA,
  );
  assert.ok(vencida);
  if (!vencida) return;
  assert.equal(diasGarantia(vencida.garantiaHasta, AHORA), 0);
  assert.equal(garantiaVencida(vencida, AHORA), true);
  assert.equal(puedePedirGarantia(vencida, AHORA), false);
});

test("prioriza garantía solicitada y cancelación sobre las fechas", () => {
  const solicitada = parsePlanPro(
    filaBase({ garantia_estado: "solicitada" }),
    AHORA,
  );
  assert.equal(solicitada?.estadoCobro, "garantia");

  const cancelada = parsePlanPro(
    filaBase({ cancelado_en: "2026-12-15T00:00:00.000Z" }),
    AHORA,
  );
  assert.equal(cancelada?.estadoCobro, "cancelado");
});

test("distingue gracia de pendiente según el corte real", () => {
  const enGracia = parsePlanPro(
    filaBase({
      fecha_visible_hasta: "2026-12-01T00:00:00.000Z",
      fecha_vencimiento: "2026-12-30T00:00:00.000Z",
    }),
    AHORA,
  );
  assert.equal(enGracia?.estadoCobro, "en_gracia");

  const pendiente = parsePlanPro(
    filaBase({
      fecha_visible_hasta: "2026-12-01T00:00:00.000Z",
      fecha_vencimiento: "2026-12-10T00:00:00.000Z",
    }),
    AHORA,
  );
  assert.equal(pendiente?.estadoCobro, "pendiente");
});

test("tolera datos faltantes o inválidos sin inventar", () => {
  assert.equal(parsePlanPro(null), null);
  assert.equal(parsePlanPro({}), null);
  assert.equal(parsePlanPro({ negocio_id: "" }), null);

  const sinTramo = parsePlanPro(
    filaBase({ tramo: 9, garantia_estado: "otro", precio_pactado_ars: null }),
    AHORA,
  );
  assert.ok(sinTramo);
  if (!sinTramo) return;
  assert.equal(sinTramo.tramo, null);
  assert.equal(sinTramo.tramoEtiqueta, "Tramo Pro");
  assert.equal(sinTramo.garantiaEstado, null);
  assert.equal(sinTramo.precioPactadoArs, null);

  assert.equal(precioMostrado(sinTramo, 35000), 35000);
  assert.equal(precioMostrado(null, 35000), 35000);
  assert.equal(precioMostrado({ ...sinTramo, precioPactadoArs: 15000 }, 35000), 15000);
});

test("etiqueta los cuatro tramos y rechaza el resto", () => {
  assert.equal(etiquetaTramo(1), "Lanzamiento 1–20");
  assert.equal(etiquetaTramo(2), "Crecimiento 21–40");
  assert.equal(etiquetaTramo(3), "Expansión 41–60");
  assert.equal(etiquetaTramo(4), "Estándar 61+");
  assert.equal(etiquetaTramo(0), "Tramo Pro");
  assert.equal(etiquetaTramo("x"), "Tramo Pro");
});
