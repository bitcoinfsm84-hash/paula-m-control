import { test } from "node:test";
import assert from "node:assert/strict";

import {
  destinoRaizPublica,
  esRutaPublica,
  normalizarRuta,
  rutaDeIngreso,
  rutaSegura,
} from "../src/lib/authRoutes.ts";

test("las rutas públicas se pueden abrir sin sesión", () => {
  for (const ruta of [
    "/login",
    "/login/",
    "/registro",
    "/terminos",
    "/aviso-legal",
    "/privacidad",
    "/cookies",
    "/auth/callback",
    "/auth/impersonar",
    "/icons/icon-192x192.png",
    "/manifest.json",
    "/favicon.ico",
    // Catálogo público (lo comparte la dueña por WhatsApp, sin login).
    "/catalogo",
    "/catalogo/paula-m-control",
    "/catalogo/paula-m-control/",
    "/catalogo/paula-m-control/0f4c2b8e-1111-4111-8111-111111111111",
    // Invitación por link: puede abrirla alguien que todavía no inició sesión.
    "/invitacion",
    "/invitacion/0f4c2b8e-1111-4111-8111-111111111111",
    "/invitacion/0f4c2b8e-1111-4111-8111-111111111111/",
    // Landing comercial y demo (Fase 12).
    "/inicio",
    "/inicio/",
    "/demo",
  ]) {
    assert.equal(esRutaPublica(ruta), true, `esperaba pública: ${ruta}`);
  }
});

test("una ruta que empieza como el catálogo o la invitación pero no lo es sigue siendo privada", () => {
  for (const ruta of [
    "/catalogos",
    "/catalogo-privado",
    "/invitaciones",
    "/invitacion-privada",
    "/inicios",
    "/demos",
  ]) {
    assert.equal(esRutaPublica(ruta), false, `esperaba privada: ${ruta}`);
  }
});

test("las pantallas de la libreta exigen sesión", () => {
  for (const ruta of [
    "/",
    "/clientes",
    "/clientes/cebff9aa-fdcd-47eb-93b0-855b6be4220f",
    "/ventas/nueva",
    "/admin",
    "/superadmin",
    "/cuenta",
  ]) {
    assert.equal(esRutaPublica(ruta), false, `esperaba privada: ${ruta}`);
  }
});

test("normaliza barras finales y query", () => {
  assert.equal(normalizarRuta("/clientes/?x=1"), "/clientes");
  assert.equal(normalizarRuta(""), "/");
  assert.equal(normalizarRuta("clientes"), "/clientes");
});

test("rutaSegura solo acepta destinos internos", () => {
  assert.equal(rutaSegura("/clientes"), "/clientes");
  assert.equal(rutaSegura("/clientes?filtro=deuda"), "/clientes?filtro=deuda");
  assert.equal(
    rutaSegura("/invitacion/0f4c2b8e-1111-4111-8111-111111111111"),
    "/invitacion/0f4c2b8e-1111-4111-8111-111111111111",
  );
  assert.equal(rutaSegura("/invitacion/x"), "/invitacion/x");

  assert.equal(rutaSegura("https://evil.example"), "/");
  assert.equal(rutaSegura("//evil.example"), "/");
  assert.equal(rutaSegura("javascript:alert(1)"), "/");
  assert.equal(rutaSegura("clientes"), "/");
  assert.equal(rutaSegura(null), "/");
  assert.equal(rutaSegura(undefined, "/admin"), "/admin");
});

test("la raíz sin sesión va a la landing y con sesión al dashboard", () => {
  assert.equal(destinoRaizPublica("/", false), "/inicio");
  assert.equal(destinoRaizPublica("", false), "/inicio");
  assert.equal(destinoRaizPublica("/?utm=ig", false), "/inicio");

  // Con sesión, `/` sigue siendo el dashboard.
  assert.equal(destinoRaizPublica("/", true), null);

  // Otras rutas no se tocan desde esta regla.
  assert.equal(destinoRaizPublica("/clientes", false), null);
  assert.equal(destinoRaizPublica("/inicio", false), null);
});

test("rutaDeIngreso conserva pathname y búsqueda", () => {
  assert.equal(rutaDeIngreso("/clientes"), "/login?next=%2Fclientes");
  assert.equal(
    rutaDeIngreso("/clientes", "?q=ana"),
    "/login?next=%2Fclientes%3Fq%3Dana",
  );
});
