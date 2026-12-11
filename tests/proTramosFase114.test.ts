import { test } from "node:test";
import assert from "node:assert/strict";

import {
  normalizarContador,
} from "../src/lib/contadorPro.ts";
import {
  PLANES_COMERCIALES,
  type PlanComercial,
} from "../src/lib/planesComerciales.ts";
import { planConTramo } from "../src/lib/planProLanding.ts";
import { validarTramoPro } from "../src/lib/proCupos.ts";
import { parseTramosPro } from "../src/lib/resumenPro.ts";

function planPro(): PlanComercial {
  const plan = PLANES_COMERCIALES.find((item) => item.id === "pro");
  assert.ok(plan);
  if (!plan) throw new Error("sin plan Pro");
  return plan;
}

test("el plan Pro de la landing conserva USD cuando el tramo lo tiene", () => {
  const conUsd = planConTramo(planPro(), 15_000, 18);
  assert.equal(conUsd.precioArs, 15_000);
  assert.equal(conUsd.precioBaseUsd, 18);

  const sinUsd = planConTramo(planPro(), 15_000, null);
  assert.equal(sinUsd.precioBaseUsd, null);
});

test("el parser de tramos tolera USD/tasa nulos y calcula etiqueta", () => {
  const tramos = parseTramosPro({
    ok: true,
    tramos: [
      {
        tramo: 1,
        desde_cupo: 1,
        hasta_cupo: 20,
        precio_ars: 15_000,
        precio_usd: null,
        ars_por_usd: null,
        etiqueta: "Lanzamiento 1–20",
      },
      {
        tramo: 2,
        desde_cupo: 21,
        hasta_cupo: 40,
        precio_ars: 20_000,
        precio_usd: "18",
        ars_por_usd: "1200",
      },
    ],
  });

  assert.ok(tramos);
  assert.equal(tramos?.length, 2);
  assert.equal(tramos?.[0]?.precioUsd, null);
  assert.equal(tramos?.[0]?.arsPorUsd, null);
  assert.equal(tramos?.[1]?.precioUsd, 18);
  assert.equal(tramos?.[1]?.arsPorUsd, 1200);
  assert.match(tramos?.[1]?.etiqueta ?? "", /Crecimiento/);
});

test("validación de tramo: USD, tasa y ARS dentro de rango", () => {
  assert.equal(validarTramoPro(1, 18, 1200), null);
  assert.equal(validarTramoPro(0, 18, 1200), "tramo_invalido");
  assert.equal(validarTramoPro(5, 18, 1200), "tramo_invalido");
  assert.equal(validarTramoPro(1, 0, 1200), "precio_usd_invalido");
  assert.equal(validarTramoPro(1, 18, 0), "tasa_invalida");
  assert.equal(validarTramoPro(1, 1, 1), "precio_ars_invalido");
});

test("el contador público expone el USD del tramo si existe", () => {
  const contador = normalizarContador({
    cupos_asignados: 27,
    siguiente_cupo: 28,
    tramo: 2,
    tramo_etiqueta: "Crecimiento 21–40",
    tope_tramo: 40,
    precio_ars: 20_000,
    precio_usd: 18,
    ars_por_usd: 1111.1111,
    altas_7d: 0,
    altas_total: 27,
  });

  assert.ok(contador);
  assert.equal(contador?.precioUsd, 18);
  assert.equal(contador?.arsPorUsd, 1111.1111);
});
