import { test } from "node:test";
import assert from "node:assert/strict";

import {
  etiquetaPluralRolGenero,
  etiquetaRolGenero,
  inferirGenero,
  normalizarGeneroRol,
  resolverGenero,
} from "../src/lib/rolGenero.ts";

/**
 * Rótulos de rol: automático por nombre, con fallback neutro.
 * La preferencia manual siempre gana.
 */

test("normaliza la preferencia guardada", () => {
  assert.equal(normalizarGeneroRol("f"), "f");
  assert.equal(normalizarGeneroRol("m"), "m");
  assert.equal(normalizarGeneroRol("n"), "n");
  assert.equal(normalizarGeneroRol("auto"), "auto");
  assert.equal(normalizarGeneroRol("x"), "auto");
  assert.equal(normalizarGeneroRol(null), "auto");
});

test("infiere por diccionario de nombres frecuentes", () => {
  assert.equal(inferirGenero("Paula Gómez"), "f");
  assert.equal(inferirGenero("sofía"), "f");
  assert.equal(inferirGenero("Juan"), "m");
  assert.equal(inferirGenero("Nicolás"), "m");
});

test("infiere por terminación cuando el nombre no está en el diccionario", () => {
  assert.equal(inferirGenero("Mora"), "f");
  assert.equal(inferirGenero("Bruno"), "m");
});

test("ante la duda devuelve neutro", () => {
  assert.equal(inferirGenero(""), "n");
  assert.equal(inferirGenero(null), "n");
  assert.equal(inferirGenero("Alexis"), "n");
});

test("la preferencia manual gana sobre el nombre", () => {
  assert.equal(resolverGenero("f", "Juan"), "f");
  assert.equal(resolverGenero("m", "Paula"), "m");
  assert.equal(resolverGenero("n", "Paula"), "n");
  assert.equal(resolverGenero("auto", "Paula"), "f");
  assert.equal(resolverGenero(null, "Paula"), "f");
  assert.equal(resolverGenero("auto", null), "n");
});

test("etiquetas singulares por género", () => {
  assert.equal(etiquetaRolGenero("admin", "f"), "Dueña");
  assert.equal(etiquetaRolGenero("admin", "m"), "Dueño");
  assert.equal(etiquetaRolGenero("admin", "n"), "Titular");
  assert.equal(etiquetaRolGenero("empleado", "f"), "Empleada");
  assert.equal(etiquetaRolGenero("empleado", "m"), "Empleado");
  assert.equal(etiquetaRolGenero("empleado", "n"), "Integrante");
  assert.equal(etiquetaRolGenero("revendedor", "f"), "Revendedora");
  assert.equal(etiquetaRolGenero("revendedor", "m"), "Revendedor");
  assert.equal(etiquetaRolGenero("revendedor", "n"), "Vendedor(a)");
  assert.equal(etiquetaRolGenero("superadmin", "n"), "Superadmin");
});

test("etiquetas plurales por género", () => {
  assert.equal(etiquetaPluralRolGenero("revendedor", "f"), "Revendedoras");
  assert.equal(etiquetaPluralRolGenero("revendedor", "m"), "Revendedores");
  assert.equal(etiquetaPluralRolGenero("revendedor", "n"), "Vendedores(as)");
  assert.equal(etiquetaPluralRolGenero("admin", "n"), "Titulares");
});
