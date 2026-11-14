import { test } from "node:test";
import assert from "node:assert/strict";

import {
  SLUG_MAX,
  esEmailValido,
  etiquetaEstado,
  etiquetaRol,
  inicialesMiembro,
  limpiarSlug,
  mensajeInvitacion,
  nombreDesdeEmail,
  rolInvitables,
  slugValido,
  sugerirSlug,
} from "../src/lib/negocio.ts";

/**
 * Tests puros del onboarding y del panel de equipo (Fase 3).
 *
 * No tocan red ni base: las reglas de slug tienen que coincidir con
 * `public.slugify()` de Postgres, y los mensajes de invitación son parte del
 * flujo ("pedile que entre con Google primero").
 */

test("limpiarSlug replica las reglas de la base", () => {
  assert.equal(limpiarSlug("Couture Boutique"), "couture-boutique");
  assert.equal(limpiarSlug("  Paula   M Control  "), "paula-m-control");
  assert.equal(limpiarSlug("Diseño Ñandú"), "diseno-nandu");
  assert.equal(limpiarSlug("Ropa & Co. 2026"), "ropa-co-2026");
  assert.equal(limpiarSlug("---hola---"), "hola");
  assert.equal(limpiarSlug("a--b---c"), "a-b-c");
  assert.equal(limpiarSlug(""), "");
  assert.equal(limpiarSlug(null), "");
  assert.equal(limpiarSlug(undefined), "");
  assert.ok(limpiarSlug("x".repeat(120)).length <= SLUG_MAX);
});

test("sugerirSlug nunca devuelve vacío", () => {
  assert.equal(sugerirSlug("Couture Boutique"), "couture-boutique");
  assert.equal(sugerirSlug("   "), "mi-negocio");
  assert.equal(sugerirSlug(null), "mi-negocio");
  assert.equal(sugerirSlug("✨✨"), "mi-negocio");
});

test("slugValido exige el formato exacto de la URL pública", () => {
  for (const slug of ["couture-boutique", "ropa2", "a", "a-b-c"]) {
    assert.equal(slugValido(slug), true, `esperaba válido: ${slug}`);
  }
  for (const slug of [
    "",
    " ",
    "Couture-Boutique",
    "couture_boutique",
    "couture--boutique",
    "-couture",
    "couture-",
    "couture boutique",
    "a/b",
    "x".repeat(SLUG_MAX + 1),
    null,
    undefined,
  ]) {
    assert.equal(slugValido(slug), false, `esperaba inválido: ${slug}`);
  }
});

test("esEmailValido acepta correos razonables y rechaza basura", () => {
  for (const email of [
    "paula@gmail.com",
    "paula.m+ventas@gmail.com",
    "empleada@boutique.com.ar",
  ]) {
    assert.equal(esEmailValido(email), true, `esperaba válido: ${email}`);
  }
  for (const email of [
    "",
    "paula",
    "paula@",
    "@gmail.com",
    "paula@gmail",
    "paula @gmail.com",
    "paula@gmail com",
    null,
    undefined,
  ]) {
    assert.equal(esEmailValido(email), false, `esperaba inválido: ${email}`);
  }
});

test("nombreDesdeEmail arma un nombre de respaldo", () => {
  assert.equal(nombreDesdeEmail("paula.lopez@gmail.com"), "Paula Lopez");
  assert.equal(nombreDesdeEmail("empleada_1@test.local"), "Empleada 1");
  assert.equal(nombreDesdeEmail(""), "Sin nombre");
  assert.equal(nombreDesdeEmail(null), "Sin nombre");
});

test("etiquetas de rol y estado del equipo", () => {
  assert.equal(etiquetaRol("admin"), "Dueña");
  assert.equal(etiquetaRol("empleado"), "Empleada");
  assert.equal(etiquetaRol("revendedor"), "Revendedora");
  assert.equal(etiquetaRol("otro"), "Sin rol");
  assert.equal(etiquetaEstado(true), "Activa");
  assert.equal(etiquetaEstado(false), "Inactiva");
});

test("solo se invitan empleadas o revendedoras", () => {
  assert.equal(rolInvitables("empleado"), true);
  assert.equal(rolInvitables("revendedor"), true);
  assert.equal(rolInvitables("admin"), false);
  assert.equal(rolInvitables(null), false);
});

test("el mensaje de 'no existe' indica el paso siguiente", () => {
  const mensaje = mensajeInvitacion("no_existe");
  assert.ok(mensaje.includes("Google"), mensaje);
  assert.ok(mensaje.toLowerCase().includes("primero"), mensaje);

  assert.ok(mensajeInvitacion("invitado").includes("acceso"));
  assert.ok(mensajeInvitacion("actualizado").toLowerCase().includes("rol"));
  assert.ok(mensajeInvitacion("no_admin").toLowerCase().includes("dueña"));
  assert.ok(mensajeInvitacion("sin_sql").includes("SQL"));
  assert.ok(mensajeInvitacion(null).length > 0);
});

test("iniciales del avatar del equipo", () => {
  assert.equal(inicialesMiembro("Paula M", "paula@gmail.com"), "PM");
  assert.equal(inicialesMiembro("", "empleada@test.local"), "E");
  assert.equal(inicialesMiembro(null, null), "?");
});
