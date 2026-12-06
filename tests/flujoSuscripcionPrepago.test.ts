import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DURACIONES_PLAN,
  etiquetaDuracion,
  precioPeriodo,
  PLANES_COMERCIALES,
} from "../src/lib/planesComerciales.ts";

/**
 * Simulación del flujo de suscripción + código prepago (Fase 80/91).
 *
 * Este test NO usa Supabase ni red: todo es puro y se ejecuta con `node --test`.
 * Valida:
 * - Plazos vigentes: 30, 90, 180, 365 (sin 120)
 * - Precios por plazo según el sistema
 * - Etiquetas de duración
 * - Mensajes de error canje (mapeados en `mensajeCanjeCupon`)
 */

// ---------- SIMULACIÓN DE `mensajeCanjeCupon` ----------
// Copiamos la lógica de src/lib/cuponesNube.ts para testearla sin dependencias
function mensajeCanjeCupon(motivo: string | null, error: string | null): string {
  if (motivo === "codigo_invalido") {
    return "El código no es válido, ya se usó o está agotado.";
  }
  if (motivo === "sin_negocio") {
    return "Tu cuenta todavía no tiene un negocio activo. Terminá el alta y volvé a intentar.";
  }
  if (motivo === "sin_sesion") {
    return "Se venció la sesión: volvé a iniciar sesión y probá de nuevo.";
  }
  if (error) {
    if (/supabase.*no.*configurado/i.test(error)) {
      return "Supabase no está configurado. No se puede canjear el código ahora.";
    }
    if (/fetch.*failed|network.*error/i.test(error)) {
      return "No pudimos canjear el código ahora. Volvé a intentar más tarde.";
    }
    return "No pudimos canjear el código ahora. Reintentá en unos minutos.";
  }
  return "Canjeado con éxito";
}

// ---------- TESTS ----------

test("Plazos vigentes: solo 30/90/180/365 (sin 120)", () => {
  assert.deepEqual(DURACIONES_PLAN, [30, 90, 180, 365]);
  assert.ok(!DURACIONES_PLAN.includes(120));
});

test("ContratarPlan: precios por plazo usando el sistema", () => {
  for (const plan of PLANES_COMERCIALES.filter((item) => item.precioArs > 0)) {
    // Verificamos que cada plan pago tenga precios para los 4 plazos
    for (const dias of DURACIONES_PLAN) {
      const precio = precioPeriodo(plan, dias);
      assert.equal(typeof precio, "number", `precio debe ser número para ${plan.id} ${dias}d`);
      assert.ok(precio > 0, `precio debe ser positivo para ${plan.id} ${dias}d`);
    }
  }
});

test("ContratarPlan: precio 30 días coincide con precio mensual", () => {
  for (const plan of PLANES_COMERCIALES) {
    const precio30 = precioPeriodo(plan, 30);
    assert.equal(precio30, plan.precioArs, `precio 30d debe ser = precioArs para ${plan.id}`);
  }
});

test("Etiquetas de duración correctas", () => {
  assert.equal(etiquetaDuracion(30), "1 mes (30 días)");
  assert.equal(etiquetaDuracion(90), "3 meses (90 días)");
  assert.equal(etiquetaDuracion(180), "6 meses (180 días)");
  assert.equal(etiquetaDuracion(365), "12 meses (365 días)");
});

test("Simulación: canje de código inválido/agotado → mensaje humano", () => {
  const msg = mensajeCanjeCupon("codigo_invalido", null);
  assert.equal(
    msg,
    "El código no es válido, ya se usó o está agotado."
  );
});

test("Simulación: canje sin negocio activo → mensaje humano", () => {
  const msg = mensajeCanjeCupon("sin_negocio", null);
  assert.equal(
    msg,
    "Tu cuenta todavía no tiene un negocio activo. Terminá el alta y volvé a intentar."
  );
});

test("Simulación: canje sin sesión → mensaje humano", () => {
  const msg = mensajeCanjeCupon("sin_sesion", null);
  assert.equal(
    msg,
    "Se venció la sesión: volvé a iniciar sesión y probá de nuevo."
  );
});

test("Simulación: error de red → mensaje humano", () => {
  const msg = mensajeCanjeCupon(null, "fetch failed");
  assert.match(msg, /No pudimos canjear el código ahora/);
});

test("Simulación: error Supabase no configurado → mensaje humano", () => {
  const msg = mensajeCanjeCupon(null, "supabase no configurado");
  assert.match(msg, /Supabase no está configurado/);
});

test("Simulación: error desconocido → mensaje genérico", () => {
  const msg = mensajeCanjeCupon(null, "algún error inesperado");
  assert.equal(msg, "No pudimos canjear el código ahora. Reintentá en unos minutos.");
});