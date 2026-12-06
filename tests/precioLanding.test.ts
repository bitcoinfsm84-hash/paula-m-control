import { test } from "node:test";
import assert from "node:assert/strict";

import { precioLanding } from "../src/lib/precioLanding.ts";
import {
  combinarPlanes,
  type PlanComercial,
} from "../src/lib/planesComerciales.ts";

/**
 * Fase 91: el importe principal de la landing respeta la moneda elegida y el
 * USD comercial no se inventa cuando falta cotización.
 */

function plan(overrides: Partial<PlanComercial> = {}): PlanComercial {
  return {
    id: "pro",
    nombre: "Pro",
    para: "Para crecer",
    precioArs: 25_650,
    precioUsdRef: 26,
    precioBaseUsd: 15,
    limiteEmpleados: 1,
    limiteRevendedores: 2,
    limiteProductos: 100,
    liberaLanding: true,
    temasLanding: ["libreta", "noir", "rose"],
    disenosLanding: ["clasico", "editorial"],
    periodos: [{ dias: 30, precioArs: 25_650 }],
    descuentos: { 30: 0 },
    ...overrides,
  };
}

const BLUE_VIVO = { arsPorUsd: 1_710, stale: false };
const BLUE_CAIDO = { arsPorUsd: 1_000, stale: true };

test("ARS con USD base: principal en pesos y USD estable aunque el blue caiga", () => {
  const precio = precioLanding({
    plan: plan(),
    duracion: 30,
    moneda: "ARS",
    cotizacion: BLUE_CAIDO,
  });

  assert.equal(precio.usaBaseUsd, true);
  assert.equal(precio.usdIncierto, false);
  assert.equal(precio.usdPeriodo, 15);
  assert.match(precio.principal, /25\.650/);
  assert.match(precio.secundario ?? "", /15,00/);
  assert.match(precio.principalPorMes, /25\.650/);
});

test("USD con base guardada: 15,00 y equivalencia en ARS", () => {
  const precio = precioLanding({
    plan: plan(),
    duracion: 30,
    moneda: "USD",
    cotizacion: BLUE_CAIDO,
  });

  assert.match(precio.principal, /15,00/);
  assert.match(precio.secundario ?? "", /25\.650/);
});

test("sin USD base y sin cotización: no inventa 26/51/103", () => {
  const precio = precioLanding({
    plan: plan({ precioBaseUsd: null }),
    duracion: 30,
    moneda: "ARS",
    cotizacion: BLUE_CAIDO,
  });

  assert.equal(precio.usdPeriodo, null);
  assert.equal(precio.usdIncierto, true);
  assert.equal(precio.secundario, null);
  // El principal en ARS sigue siendo el guardado.
  assert.match(precio.principal, /25\.650/);
});

test("sin USD base y con blue vivo: deriva 15,00 del ARS guardado", () => {
  const precio = precioLanding({
    plan: plan({ precioBaseUsd: null }),
    duracion: 30,
    moneda: "ARS",
    cotizacion: BLUE_VIVO,
  });

  assert.equal(precio.usdPeriodo, 15);
  assert.equal(precio.usdIncierto, false);
  assert.match(precio.secundario ?? "", /15,00/);
});

test("un USD base guardado manda sobre el blue (no cambia con la tasa)", () => {
  const con15 = precioLanding({
    plan: plan({ precioBaseUsd: 15 }),
    duracion: 30,
    moneda: "USD",
    cotizacion: { arsPorUsd: 2_000, stale: false },
  });

  assert.equal(con15.usdPeriodo, 15);
});

test("el descuento por plazo se aplica al USD base", () => {
  const precio = precioLanding({
    plan: plan({
      periodos: [{ dias: 90, precioArs: 73_103 }],
      descuentos: { 30: 0, 90: 0.05 },
    }),
    duracion: 90,
    moneda: "USD",
    cotizacion: BLUE_CAIDO,
  });

  // 15 USD × 3 meses × 0,95 = 42,75
  assert.equal(precio.usdPeriodo, 42.75);
  assert.match(precio.principal, /42,75/);
});

test("LATAM convierte desde el USD base con las tasas", () => {
  const precio = precioLanding({
    plan: plan(),
    duracion: 30,
    moneda: "MXN",
    cotizacion: { ...BLUE_CAIDO, tasas: { MXN: 18.5 } },
  });

  // 15 USD × 18,5 = 277,5 MXN
  assert.match(precio.principal, /277/);
  assert.match(precio.secundario ?? "", /25\.650/);
});

test("moneda inválida cae a ARS", () => {
  const precio = precioLanding({
    plan: plan(),
    duracion: 30,
    moneda: "XXX",
    cotizacion: BLUE_CAIDO,
  });

  assert.equal(precio.moneda, "ARS");
  assert.match(precio.principal, /25\.650/);
});

test("combinarPlanes propaga precioBaseUsd y no lo inventa si falta", () => {
  const conBase = combinarPlanes([
    {
      nombre: "Pro",
      precioArs: 25_650,
      precioBaseUsd: 15,
      limiteEmpleados: 2,
      limiteRevendedores: 2,
      limiteProductos: 100,
      liberaLanding: true,
      diasDuracion: 30,
    },
  ]);
  assert.equal(conBase[0]?.precioBaseUsd, 15);

  const sinBase = combinarPlanes([
    {
      nombre: "Pro",
      precioArs: 25_650,
      limiteEmpleados: 2,
      limiteRevendedores: 2,
      limiteProductos: 100,
      liberaLanding: true,
      diasDuracion: 30,
    },
  ]);
  assert.equal(sinBase[0]?.precioBaseUsd, null);
});
