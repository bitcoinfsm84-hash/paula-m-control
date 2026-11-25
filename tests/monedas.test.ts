import { test } from "node:test";
import assert from "node:assert/strict";

import {
  MONEDAS,
  MONEDA_BASE,
  configMoneda,
  convertirAArs,
  convertirDesdeArs,
  esMoneda,
  etiquetaMoneda,
  etiquetaMonedaConCodigo,
  formatearMoneda,
  normalizarMoneda,
  simboloMoneda,
} from "../src/lib/monedas.ts";
import { precioCatalogo } from "../src/lib/catalogo.ts";

/**
 * Contrato puro de monedas (Fase 85).
 *
 * No toca Supabase ni APIs de cotización: las tasas son de referencia y las
 * conversiones son sólo para mostrar.
 */

test("la lista de monedas es única y ARS es la base", () => {
  assert.equal(MONEDA_BASE, "ARS");
  assert.equal(new Set(MONEDAS).size, MONEDAS.length);
  assert.ok(MONEDAS.includes("USD"));
  assert.ok(MONEDAS.includes("BRL"));
});

test("esMoneda y normalizarMoneda toleran basura", () => {
  for (const moneda of MONEDAS) {
    assert.equal(esMoneda(moneda), true);
  }
  assert.equal(esMoneda("ars"), false, "sensible a mayúsculas");
  assert.equal(esMoneda("EUR"), false);
  assert.equal(esMoneda(null), false);

  assert.equal(normalizarMoneda("USD"), "USD");
  assert.equal(normalizarMoneda("eur"), "ARS");
  assert.equal(normalizarMoneda(undefined), "ARS");
});

test("las conversiones usan las tasas de referencia", () => {
  assert.equal(convertirDesdeArs(15000, "ARS"), 15000);
  assert.equal(convertirDesdeArs(15000, "USD"), 15);
  assert.equal(convertirDesdeArs(0, "USD"), 0);
  assert.equal(convertirDesdeArs(Number.NaN, "USD"), 0);

  assert.equal(convertirAArs(15, "USD"), 15000);
  assert.equal(convertirAArs(1000, "ARS"), 1000);

  // Ida y vuelta con la tasa configurada.
  for (const moneda of MONEDAS) {
    const tasa = configMoneda(moneda).arsPorUnidad;
    assert.ok(tasa > 0);
    const ida = convertirDesdeArs(100000, moneda);
    assert.equal(Math.round(convertirAArs(ida, moneda)), 100000);
  }
});

test("formatea cada moneda con su símbolo y decimales", () => {
  const ars = formatearMoneda(15000, "ARS");
  assert.ok(ars.includes("15.000"));
  assert.ok(ars.startsWith("$"));

  const usd = formatearMoneda(15000, "USD");
  assert.ok(usd.includes("15.000"));
  assert.ok(usd.includes("US$"));

  const clp = formatearMoneda(15000.6, "CLP");
  assert.ok(!clp.includes(","), "CLP no muestra decimales");

  const brl = formatearMoneda(15000.5, "BRL");
  assert.ok(brl.includes("R$"));

  // `precioCatalogo` sigue usando ARS por defecto (contrato Fase 51).
  assert.equal(precioCatalogo(15000), formatearMoneda(15000, "ARS"));
  assert.equal(precioCatalogo(15000, "USD"), usd);
});

test("etiquetas y símbolos por moneda", () => {
  assert.equal(etiquetaMoneda("USD"), "Dólar estadounidense");
  assert.equal(etiquetaMoneda(null), "Peso argentino");
  assert.equal(etiquetaMonedaConCodigo("BRL"), "BRL · Real brasileño");
  assert.equal(simboloMoneda("PEN"), "S/");
  assert.equal(simboloMoneda("ARS"), "$");
});

test("las tasas de referencia son finitas y positivas", () => {
  for (const moneda of MONEDAS) {
    const config = configMoneda(moneda);
    assert.ok(Number.isFinite(config.arsPorUnidad) && config.arsPorUnidad > 0);
    assert.ok(config.decimales === 0 || config.decimales === 2);
    assert.ok(config.etiqueta.length > 0);
    assert.ok(config.simbolo.length > 0);
  }
  // Tasa de referencia del dólar, usada por la landing y Superadmin.
  assert.equal(configMoneda("USD").arsPorUnidad, 1000);
});
