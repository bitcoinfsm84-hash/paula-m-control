import { test } from "node:test";
import assert from "node:assert/strict";

import {
  CLAVE_COTIZACION,
  COTIZACION_TTL_MS,
  cotizacionFallback,
  cotizacionVencida,
  guardarCotizacionCache,
  leerCotizacionCache,
  normalizarCotizacion,
  normalizarTasas,
  type AlmacenCotizacion,
  type Cotizacion,
} from "../src/lib/cotizacion.ts";
import { ARS_POR_USD_FALLBACK } from "../src/lib/monedas.ts";

/**
 * Contrato puro de la cotización (Fase 86/87).
 *
 * Sin red: normaliza blue + tasas LATAM, cachea con TTL y cae al fallback.
 */

const TASAS = {
  MXN: 18.5,
  CLP: 950,
  COP: 4000,
  UYU: 40,
  PEN: 3.7,
  BRL: 5.4,
} as const;

const BUENA: Cotizacion = {
  arsPorUsd: 1200,
  tasas: { ...TASAS },
  fuente: "dolarapi",
  fuenteTasas: "open.er-api",
  actualizadoEn: "2026-11-25T12:00:00.000Z",
  actualizadoTasasEn: "2026-11-25T12:00:00.000Z",
  stale: false,
  staleTasas: false,
};

function almacenFalso(): AlmacenCotizacion & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => {
      datos.set(clave, valor);
    },
  };
}

test("el fallback usa la referencia y queda marcado como stale", () => {
  const fallback = cotizacionFallback();
  assert.equal(fallback.arsPorUsd, ARS_POR_USD_FALLBACK);
  assert.equal(fallback.fuente, "fallback");
  assert.equal(fallback.fuenteTasas, "fallback");
  assert.deepEqual(fallback.tasas, {});
  assert.equal(fallback.stale, true);
  assert.equal(fallback.staleTasas, true);
  assert.equal(fallback.actualizadoEn, null);
});

test("normaliza la respuesta del proxy (blue + tasas)", () => {
  const directa = normalizarCotizacion({
    ok: true,
    arsPorUsd: 1234.5,
    tasas: TASAS,
    fuente: "dolarapi",
    fuenteTasas: "open.er-api",
    actualizadoEn: "2026-11-25T12:00:00.000Z",
    actualizadoTasasEn: "2026-11-25T12:00:00.000Z",
  });
  assert.equal(directa.arsPorUsd, 1234.5);
  assert.equal(directa.fuente, "dolarapi");
  assert.equal(directa.tasas.MXN, 18.5);
  assert.equal(directa.staleTasas, false);

  const venta = normalizarCotizacion({ venta: 1190 });
  assert.equal(venta.arsPorUsd, 1190);
  assert.equal(venta.staleTasas, true, "sin tasas queda incompleta");

  const conStale = normalizarCotizacion({ arsPorUsd: 1000, stale: true });
  assert.equal(conStale.stale, true);
});

test("normalizarTasas acepta claves en minúscula y descarta basura", () => {
  const desdeJsDelivr = normalizarTasas({
    mxn: 18.7,
    brl: 5.5,
    eur: 0.92,
    clp: 0,
    cop: "4000",
    pen: -3,
  });
  assert.equal(desdeJsDelivr.MXN, 18.7);
  assert.equal(desdeJsDelivr.BRL, 5.5);
  assert.equal(desdeJsDelivr.COP, 4000);
  assert.equal(desdeJsDelivr.CLP, undefined);
  assert.equal(desdeJsDelivr.PEN, undefined);
  assert.equal((desdeJsDelivr as Record<string, unknown>).EUR, undefined);

  assert.deepEqual(normalizarTasas(null), {});
  assert.deepEqual(normalizarTasas("texto"), {});
});

test("normalizarCotizacion cae al fallback con datos inválidos", () => {
  for (const valor of [null, undefined, "texto", 42, {}, { arsPorUsd: 0 }, { venta: -5 }]) {
    const cotizacion = normalizarCotizacion(valor);
    assert.equal(cotizacion.arsPorUsd, ARS_POR_USD_FALLBACK);
    assert.equal(cotizacion.stale, true);
    assert.deepEqual(cotizacion.tasas, {});
  }
});

test("la caché respeta el TTL y se puede leer", () => {
  const almacen = almacenFalso();
  const ahora = 1_000_000_000_000;

  guardarCotizacionCache(almacen, BUENA, ahora);
  assert.ok(almacen.datos.has(CLAVE_COTIZACION));

  const leida = leerCotizacionCache(almacen, ahora + 1000);
  assert.equal(leida?.arsPorUsd, 1200);
  assert.equal(leida?.tasas.MXN, 18.5);
  assert.equal(leida?.fuenteTasas, "open.er-api");

  assert.equal(
    leerCotizacionCache(almacen, ahora + COTIZACION_TTL_MS),
    null,
    "al vencer el TTL no se usa",
  );

  assert.equal(leerCotizacionCache(null, ahora), null);
});

test("la caché ignora JSON roto o fallbacks guardados", () => {
  const almacen = almacenFalso();
  almacen.setItem(CLAVE_COTIZACION, "{no es json");
  assert.equal(leerCotizacionCache(almacen, 1000), null);

  const ahora = 1_000_000_000_000;
  guardarCotizacionCache(almacen, cotizacionFallback(), ahora);
  assert.equal(
    leerCotizacionCache(almacen, ahora + 1000),
    null,
    "un fallback guardado no cuenta como cotización buena",
  );
});

test("cotizacionVencida detecta fallback y fecha vieja", () => {
  const ahora = 1_000_000_000_000;
  assert.equal(cotizacionVencida(cotizacionFallback(), ahora), true);
  assert.equal(cotizacionVencida(BUENA, ahora), false);

  const vieja: Cotizacion = {
    ...BUENA,
    actualizadoEn: new Date(ahora - COTIZACION_TTL_MS - 1000).toISOString(),
  };
  assert.equal(cotizacionVencida(vieja, ahora), true);
});
