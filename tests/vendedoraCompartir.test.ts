import { test } from "node:test";
import assert from "node:assert/strict";

import {
  destinoWhatsapp,
  limpiarNombreVendedor,
  referidoParaCompartir,
} from "../src/lib/catalogo.ts";

/**
 * Fase 51 — E1/E2: vendedora visible, destino del WhatsApp del catálogo y
 * `?ref=` del link compartido desde el panel.
 */

const NEGOCIO = {
  telefono: "11 5555-0101",
  nombre_negocio: "Paula M Control",
};

/* -------------------------------------------------------------------------- */
/* limpiarNombreVendedor                                                      */
/* -------------------------------------------------------------------------- */

test("limpiarNombreVendedor recorta, colapsa y quita control/HTML", () => {
  assert.equal(limpiarNombreVendedor("  Lucía   Pérez  "), "Lucía Pérez");
  assert.equal(limpiarNombreVendedor("A\u0000B<C>"), "A B C");
  assert.equal(limpiarNombreVendedor(""), null);
  assert.equal(limpiarNombreVendedor("   "), null);
  assert.equal(limpiarNombreVendedor(null), null);
  assert.equal(limpiarNombreVendedor(undefined), null);

  // Tope de 60 caracteres.
  const largo = limpiarNombreVendedor("x".repeat(120));
  assert.equal(largo?.length, 60);
});

/* -------------------------------------------------------------------------- */
/* destinoWhatsapp                                                            */
/* -------------------------------------------------------------------------- */

test("con vendedora y teléfono, el destino es la vendedora", () => {
  const destino = destinoWhatsapp(NEGOCIO, {
    telefono: "11 5555-0202",
    nombre: "  Lucía ",
  });

  assert.ok(destino);
  assert.equal(destino.origen, "vendedora");
  assert.equal(destino.nombre, "Lucía");
  // Normalizado para wa.me (54 9 11 …).
  assert.match(destino.telefono, /^54/);
});

test("sin teléfono de la vendedora, cae al negocio", () => {
  const destino = destinoWhatsapp(NEGOCIO, {
    telefono: null,
    nombre: "Lucía",
  });

  assert.ok(destino);
  assert.equal(destino.origen, "negocio");
  assert.equal(destino.nombre, "Paula M Control");
});

test("vendedora con teléfono inválido también cae al negocio", () => {
  const destino = destinoWhatsapp(NEGOCIO, { telefono: "abc", nombre: "X" });
  assert.equal(destino?.origen, "negocio");
});

test("sin ningún teléfono, no hay destino (se copia el mensaje)", () => {
  assert.equal(
    destinoWhatsapp({ telefono: null, nombre_negocio: "Paula M Control" }),
    null,
  );
  assert.equal(destinoWhatsapp({ telefono: "" }), null);
  // Vendedora sin teléfono + negocio sin teléfono.
  assert.equal(
    destinoWhatsapp({ telefono: null }, { telefono: null, nombre: "X" }),
    null,
  );
});

/* -------------------------------------------------------------------------- */
/* referidoParaCompartir                                                      */
/* -------------------------------------------------------------------------- */

test("revendedoras y empleadas comparten con su propio ref", () => {
  assert.equal(referidoParaCompartir("revendedor", "u-1"), "u-1");
  assert.equal(referidoParaCompartir("empleado", "u-2"), "u-2");
});

test("la dueña no se atribuye y sin usuario no hay ref", () => {
  assert.equal(referidoParaCompartir("admin", "u-3"), null);
  assert.equal(referidoParaCompartir("revendedor", null), null);
  assert.equal(referidoParaCompartir(null, "u-4"), null);
  assert.equal(referidoParaCompartir("empleado", "   "), null);
});
