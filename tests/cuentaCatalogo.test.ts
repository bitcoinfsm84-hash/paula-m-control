import { test } from "node:test";
import assert from "node:assert/strict";

import {
  vistaCatalogoPanel,
  type EntradaCatalogoPanel,
} from "../src/components/cuenta/catalogoPanel.ts";

/**
 * Estado de la tarjeta "Catálogo público" del panel privado.
 *
 * Puro a propósito: no importa React ni Dexie, así corre en Node y bloquea una
 * regresión de estados (slug faltante, superadmin, teléfono sin cargar) antes
 * de que la dueña vea una pantalla rota o un link que no existe.
 */

const SLUG = "paula-m-control";

function entrada(extra: Partial<EntradaCatalogoPanel> = {}): EntradaCatalogoPanel {
  return { slug: SLUG, telefono: "11 2345 6789", ...extra };
}

test("con slug y teléfono la tarjeta queda lista y sin avisos", () => {
  const vista = vistaCatalogoPanel(entrada());

  assert.equal(vista.estado, "listo");
  assert.equal(vista.habilitado, true);
  assert.equal(vista.slug, SLUG);
  assert.deepEqual(vista.avisos, []);
});

test("sin teléfono el catálogo se ve, pero avisa que faltan los botones de WhatsApp", () => {
  const vista = vistaCatalogoPanel(entrada({ telefono: "" }));

  assert.equal(vista.habilitado, true);
  assert.equal(vista.avisos.length, 1);
  assert.equal(vista.avisos[0]?.tono, "info");
  assert.match(vista.avisos[0]?.texto ?? "", /teléfono/i);
  assert.match(vista.avisos[0]?.texto ?? "", /WhatsApp/i);
});

test("sin slug queda deshabilitado con el aviso del SQL de la Fase 2.1", () => {
  const vista = vistaCatalogoPanel(entrada({ slug: null }));

  assert.equal(vista.estado, "sin-slug");
  assert.equal(vista.habilitado, false);
  assert.equal(vista.slug, null);
  assert.equal(vista.avisos[0]?.tono, "amber");
  assert.match(vista.avisos[0]?.texto ?? "", /Fase 2\.1/);
  assert.match(vista.avisos[0]?.texto ?? "", /SQL/);
});

test("si además falta el SQL multi-tenant el aviso lo menciona", () => {
  const vista = vistaCatalogoPanel(
    entrada({ slug: null, sinMigracion: true }),
  );

  assert.equal(vista.habilitado, false);
  assert.match(vista.avisos[0]?.texto ?? "", /multi-tenant/i);
});

test("el superadmin nunca tiene catálogo propio, aunque haya slug cacheado", () => {
  const vista = vistaCatalogoPanel(
    entrada({ esSuperadmin: true, slug: SLUG, telefono: "11 2345 6789" }),
  );

  assert.equal(vista.estado, "superadmin");
  assert.equal(vista.habilitado, false);
  assert.equal(vista.slug, null);
  assert.equal(vista.avisos.length, 1);
  assert.match(vista.avisos[0]?.texto ?? "", /soporte/i);
});

test("un slug con espacios se limpia antes de armar el link", () => {
  const vista = vistaCatalogoPanel(entrada({ slug: `  ${SLUG}  ` }));

  assert.equal(vista.slug, SLUG);
  assert.equal(vista.habilitado, true);
});

test("un slug vacío cuenta como sin slug", () => {
  const vista = vistaCatalogoPanel(entrada({ slug: "   " }));

  assert.equal(vista.estado, "sin-slug");
  assert.equal(vista.habilitado, false);
});
