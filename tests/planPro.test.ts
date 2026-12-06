import { test } from "node:test";
import assert from "node:assert/strict";

import {
  BENEFICIOS_PLAN_PRO,
  LIMITE_PRODUCTOS_GRATIS,
  bajadaPlanPro,
  linkPlanProWhatsApp,
  mensajePlanProWhatsApp,
  puedeAgregarProducto,
  textoUsoProductos,
  tituloPlanPro,
} from "../src/lib/planPro.ts";

/**
 * Contrato del modelo freemium: tope de 30 productos en Plan Gratis, textos de
 * conversión y mensaje prearmado de WhatsApp para activar el Plan Pro.
 */

test("el Plan Gratis permite hasta 30 productos y el Pro no tiene tope", () => {
  assert.equal(LIMITE_PRODUCTOS_GRATIS, 30);
  assert.equal(puedeAgregarProducto(false, 0), true);
  assert.equal(puedeAgregarProducto(false, 29), true);
  assert.equal(puedeAgregarProducto(false, 30), false);
  assert.equal(puedeAgregarProducto(false, 31), false);
  assert.equal(puedeAgregarProducto(true, 30), true);
  assert.equal(puedeAgregarProducto(true, 500), true);
  // Valores inválidos se sanean, nunca habilitan de más.
  assert.equal(puedeAgregarProducto(false, Number.NaN), true);
  assert.equal(puedeAgregarProducto(false, -4), true);
});

test("el indicador de uso muestra el tope sólo en Plan Gratis", () => {
  assert.equal(textoUsoProductos(false, 12), "12 / 30 productos usados");
  assert.equal(textoUsoProductos(false, 30), "30 / 30 productos usados");
  assert.equal(textoUsoProductos(true, 31), "31 productos · Plan Pro");
  assert.equal(textoUsoProductos(true, 1), "1 producto · Plan Pro");
});

test("los textos de conversión existen para cada motivo", () => {
  for (const motivo of ["productos", "landing", "revendedoras", "general"] as const) {
    assert.ok(tituloPlanPro(motivo).length > 0);
    assert.ok(bajadaPlanPro(motivo).length > 0);
  }
  assert.match(tituloPlanPro("productos"), /30 productos/);
  assert.match(tituloPlanPro("landing"), /Landing Page/);
  assert.equal(BENEFICIOS_PLAN_PRO.length, 3);
});

test("el mensaje de WhatsApp pide el Plan Pro e incluye el comercio", () => {
  const base = mensajePlanProWhatsApp(null);
  assert.match(base, /^Hola Franco, quiero activar el Plan Pro de GADU Control/);
  assert.match(base, /publicar mi Landing Page/);
  assert.match(base, /liberar revendedoras/);
  assert.match(base, /cargar más productos/);
  assert.equal(base.includes("Mi comercio es"), false);

  const conComercio = mensajePlanProWhatsApp("  Boutique Sol  ");
  assert.match(conComercio, /Mi comercio es Boutique Sol\.$/);
});

test("el link usa el WhatsApp comercial configurado o abre sin destinatario", () => {
  const sinNumero = linkPlanProWhatsApp("Boutique Sol", {});
  assert.match(sinNumero, /^https:\/\/wa\.me\/\?text=/);
  assert.match(decodeURIComponent(sinNumero), /Boutique Sol/);

  const conNumero = linkPlanProWhatsApp("Boutique Sol", {
    NEXT_PUBLIC_WHATSAPP_COBRO: "+54 9 351 555-4444",
  });
  assert.match(conNumero, /^https:\/\/wa\.me\/5493515554444\?text=/);
  assert.match(decodeURIComponent(conNumero), /Hola Franco/);
});
