import { test } from "node:test";
import assert from "node:assert/strict";

import {
  MONEDAS,
  MONEDA_BASE,
  MONEDA_VISTA_DEFAULT,
  ARS_POR_USD_FALLBACK,
  configMoneda,
  convertirAArs,
  convertirDesdeArs,
  convertirDesdeUsd,
  esMoneda,
  etiquetaMoneda,
  etiquetaMonedaConCodigo,
  formatearMoneda,
  normalizarArsPorUsd,
  normalizarMoneda,
  normalizarMonedaVista,
  simboloMoneda,
  unidadesPorUsd,
} from "../src/lib/monedas.ts";
import { arsDesdeUsd, usdDesdeArs } from "../src/lib/preciosPlan.ts";
import { precioCatalogo } from "../src/lib/catalogo.ts";

/**
 * Contrato puro de monedas (Fase 86): base USD de referencia y ARS por blue.
 *
 * No toca Supabase ni APIs de cotización: la tasa blue llega por parámetro y
 * hay un fallback determinista para los tests.
 */

const BLUE = 1200;

test("la lista es única; ARS es la base de datos y USD la de vista", () => {
  assert.equal(MONEDA_BASE, "ARS");
  assert.equal(MONEDA_VISTA_DEFAULT, "USD");
  assert.equal(new Set(MONEDAS).size, MONEDAS.length);
  assert.ok(MONEDAS.includes("USD"));
  assert.ok(MONEDAS.includes("BRL"));
});

test("esMoneda / normalizarMoneda toleran basura", () => {
  for (const moneda of MONEDAS) {
    assert.equal(esMoneda(moneda), true);
  }
  assert.equal(esMoneda("usd"), false, "sensible a mayúsculas");
  assert.equal(esMoneda("EUR"), false);
  assert.equal(esMoneda(null), false);

  assert.equal(normalizarMoneda("USD"), "USD");
  assert.equal(normalizarMoneda("eur"), "ARS");
  assert.equal(normalizarMoneda(undefined), "ARS");

  assert.equal(normalizarMonedaVista("ARS"), "ARS");
  assert.equal(normalizarMonedaVista("eur"), "USD");
  assert.equal(normalizarMonedaVista(null), "USD");
});

test("el dólar blue se sanea con fallback", () => {
  assert.equal(normalizarArsPorUsd(BLUE), BLUE);
  assert.equal(normalizarArsPorUsd(0), ARS_POR_USD_FALLBACK);
  assert.equal(normalizarArsPorUsd(-10), ARS_POR_USD_FALLBACK);
  assert.equal(normalizarArsPorUsd(Number.NaN), ARS_POR_USD_FALLBACK);
  assert.equal(normalizarArsPorUsd(undefined), ARS_POR_USD_FALLBACK);
});

test("conversión desde USD: ARS usa blue y LATAM usa unidades por USD", () => {
  // Base de referencia: US$ 20/mes.
  assert.equal(convertirDesdeUsd(20, "USD"), 20);
  assert.equal(convertirDesdeUsd(20, "ARS", { arsPorUsd: BLUE }), 24000);
  assert.equal(convertirDesdeUsd(20, "ARS"), 20000, "fallback 1.000");
  assert.equal(convertirDesdeUsd(20, "MXN"), 20 * unidadesPorUsd("MXN"));
  assert.equal(convertirDesdeUsd(20, "MXN"), 370);
  assert.equal(convertirDesdeUsd(20, "BRL"), 108);
});

test("conversión desde ARS pasa por USD con blue", () => {
  assert.equal(convertirDesdeArs(24000, "USD", { arsPorUsd: BLUE }), 20);
  assert.equal(convertirDesdeArs(24000, "ARS", { arsPorUsd: BLUE }), 24000);
  assert.equal(
    convertirDesdeArs(24000, "MXN", { arsPorUsd: BLUE }),
    20 * unidadesPorUsd("MXN"),
  );
  assert.equal(
    convertirDesdeArs(15000, "USD"),
    15,
    "sin blue usa el fallback histórico",
  );
});

test("ida y vuelta con blue y con las monedas LATAM", () => {
  for (const moneda of MONEDAS) {
    const ida = convertirDesdeUsd(20, moneda, { arsPorUsd: BLUE });
    const vuelta =
      moneda === "ARS"
        ? ida / BLUE
        : moneda === "USD"
          ? ida
          : ida / unidadesPorUsd(moneda);
    assert.ok(Math.abs(vuelta - 20) < 1e-9, `ida/vuelta ${moneda}`);
  }

  assert.equal(convertirAArs(20, "USD", { arsPorUsd: BLUE }), 24000);
  assert.equal(convertirAArs(20, "ARS", { arsPorUsd: BLUE }), 20);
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

test("las tasas automáticas pisan a las constantes y caen a ellas si faltan", () => {
  const tasas = { unidadesPorUsd: { MXN: 20, BRL: 5.8 } };

  assert.equal(convertirDesdeUsd(20, "MXN", tasas), 400);
  assert.equal(convertirDesdeUsd(20, "BRL", tasas), 116);
  // Sin override para CLP usa la constante.
  assert.equal(convertirDesdeUsd(20, "CLP", tasas), 20 * 950);

  // Overrides inválidos se ignoran.
  assert.equal(
    convertirDesdeUsd(20, "MXN", { unidadesPorUsd: { MXN: 0 } }),
    370,
  );
  assert.equal(
    convertirDesdeUsd(20, "MXN", { unidadesPorUsd: { MXN: Number.NaN } }),
    370,
  );

  // Conversión desde ARS también usa el override.
  assert.equal(
    convertirDesdeArs(24000, "MXN", { arsPorUsd: BLUE, ...tasas }),
    400,
  );
  assert.equal(
    convertirAArs(20, "MXN", { arsPorUsd: BLUE, unidadesPorUsd: { MXN: 20 } }),
    1200,
  );
});

test("patrón de referencia: principal en USD y equivalencia debajo", () => {
  // La landing y el Superadmin muestran el principal en USD y la
  // equivalencia convertida en la moneda elegida.
  const principal = formatearMoneda(20, "USD");
  assert.ok(principal.includes("US$"));
  assert.ok(principal.includes("20"));

  assert.equal(convertirDesdeUsd(20, "USD"), 20);
  assert.equal(convertirDesdeUsd(20, "ARS", { arsPorUsd: BLUE }), 24000);
  assert.equal(convertirDesdeUsd(20, "MXN"), 370);
  assert.equal(formatearMoneda(24000, "ARS").startsWith("$"), true);
});

test("coherencia USD ⇄ ARS del panel (base comercial en USD)", () => {
  // Fase 89: el editor trabaja en USD y guarda el ARS al blue vigente, así la
  // landing y el panel muestran el mismo precio.
  const ars = arsDesdeUsd(20, { arsPorUsd: BLUE });
  assert.equal(ars, 24_000);
  assert.equal(convertirDesdeUsd(usdDesdeArs(ars, { arsPorUsd: BLUE }), "ARS", {
    arsPorUsd: BLUE,
  }), ars);

  // El ARS guardado también se puede leer como USD con la misma tasa.
  assert.equal(
    Math.round(usdDesdeArs(24_000, { arsPorUsd: BLUE }) * 100) / 100,
    20,
  );

  // Sin cotización, la conversión cae al fallback determinista.
  assert.equal(arsDesdeUsd(20, { arsPorUsd: null }), 20 * ARS_POR_USD_FALLBACK);
});

test("etiquetas, símbolos y tasas por moneda", () => {
  assert.equal(etiquetaMoneda("USD"), "Dólar estadounidense");
  assert.equal(etiquetaMoneda(null), "Peso argentino");
  assert.equal(etiquetaMonedaConCodigo("BRL"), "BRL · Real brasileño");
  assert.equal(simboloMoneda("PEN"), "S/");
  assert.equal(simboloMoneda("ARS"), "$");

  assert.equal(configMoneda("USD").unidadesPorUsd, 1);
  for (const moneda of MONEDAS) {
    const config = configMoneda(moneda);
    assert.ok(config.decimales === 0 || config.decimales === 2);
    assert.ok(config.etiqueta.length > 0);
    assert.ok(config.simbolo.length > 0);
  }
  assert.ok(ARS_POR_USD_FALLBACK > 0);
});
