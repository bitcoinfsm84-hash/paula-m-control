import { test } from "node:test";
import assert from "node:assert/strict";

import {
  esPruebaProActiva,
  etiquetaEstadoSuscripcion,
  evaluarSuscripcion,
} from "../src/lib/suscripcion.ts";
import { puedeCancelar } from "../src/lib/proCupos.ts";
import { parseResumenPro } from "../src/lib/resumenPro.ts";

/**
 * Prueba Pro (Fase 114): overlay de 15 días sobre Freemium. No cambia el plan
 * guardado, el cupo ni el precio; al vencer vuelve a Freemium sin bloquear.
 */

const AHORA = new Date("2026-12-11T12:00:00.000Z");

test("la prueba Pro está activa solo si fue usada y no venció", () => {
  assert.equal(
    esPruebaProActiva("2026-12-26T12:00:00.000Z", true, AHORA),
    true,
  );
  assert.equal(
    esPruebaProActiva("2026-12-10T12:00:00.000Z", true, AHORA),
    false,
  );
  assert.equal(
    esPruebaProActiva("2026-12-26T12:00:00.000Z", false, AHORA),
    false,
  );
  assert.equal(esPruebaProActiva(null, true, AHORA), false);
});

test("durante la prueba no se bloquea y el estado efectivo es trial", () => {
  const evaluado = evaluarSuscripcion(
    {
      estado: "activo",
      fechaVencimiento: "2126-01-01T00:00:00.000Z",
      saldoDisponible: 0,
      esPruebaPro: true,
      proTrialHasta: "2026-12-26T12:00:00.000Z",
    },
    AHORA,
  );

  assert.equal(evaluado.estadoEfectivo, "trial");
  assert.equal(evaluado.vencida, false);
  assert.equal(evaluado.bloqueada, false);
  assert.equal(evaluado.motivo, "ok");
  assert.equal(evaluado.diasRestantes, 15);
});

test("etiqueta de prueba Pro sin cambiar el resto", () => {
  assert.equal(etiquetaEstadoSuscripcion("trial", true), "Prueba Pro");
  assert.equal(etiquetaEstadoSuscripcion("trial", false), "Prueba gratis");
  assert.equal(etiquetaEstadoSuscripcion("activo", false), "Activa");
});

test("SuperAdmin marca la prueba y no ofrece cancelar como plan pago", () => {
  const resumen = parseResumenPro({
    ok: true,
    bloques: [],
    negocios: [
      {
        negocio_id: "n-1",
        nombre_negocio: "Boutique",
        plan_codigo: "freemium",
        es_prueba_pro: true,
        pro_trial_hasta: "2026-12-26T12:00:00.000Z",
      },
    ],
  });

  assert.ok(resumen);
  const negocio = resumen?.negocios[0];
  assert.equal(negocio?.esPruebaPro, true);
  assert.equal(negocio?.proTrialHasta, "2026-12-26T12:00:00.000Z");
  assert.equal(
    negocio
      ? puedeCancelar({
          esLifetime: negocio.esLifetime,
          estadoCobro: negocio.estadoCobro,
          planCodigo: negocio.planCodigo,
          esPruebaPro: negocio.esPruebaPro,
        })
      : true,
    false,
  );
});
