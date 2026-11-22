import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ACCION_BOTON_BUSCAR,
  ID_BUSCADOR_CATALOGO,
  PLACEHOLDER_BUSQUEDA_CATALOGO,
  SECCIONES_CATALOGO,
  comportamientoScroll,
  destinoVolverCatalogo,
  mostrarBuscadorRapido,
} from "../src/components/catalogo/navegacion.ts";

test("los accesos rápidos apuntan a secciones existentes y únicas", () => {
  const ids = Object.values(SECCIONES_CATALOGO);
  assert.deepEqual(ids, [
    "combos",
    "intereses-comprador",
    "productos",
    "sondeo",
  ]);
  assert.equal(new Set(ids).size, ids.length);
});

test("el scroll programático respeta prefers-reduced-motion", () => {
  assert.equal(comportamientoScroll(true), "auto");
  assert.equal(comportamientoScroll(false), "smooth");
});

test("el acceso rápido de búsqueda aparece al bajar en móvil", () => {
  assert.equal(ID_BUSCADOR_CATALOGO, "buscador-catalogo");
  assert.equal(mostrarBuscadorRapido(0), false);
  assert.equal(mostrarBuscadorRapido(480), false);
  assert.equal(mostrarBuscadorRapido(481), true);
});

test("volver al catálogo usa el historial y cae al listado si no hay", () => {
  assert.deepEqual(destinoVolverCatalogo(2, "/catalogo/x"), { accion: "back" });
  assert.deepEqual(destinoVolverCatalogo(1, "/catalogo/x"), {
    accion: "push",
    href: "/catalogo/x",
  });
});

test("el buscador usa el texto acordado y el botón abre intereses", () => {
  assert.equal(PLACEHOLDER_BUSQUEDA_CATALOGO, "Buscar por nombre o categoría...");
  assert.equal(ACCION_BOTON_BUSCAR, "abrir-intereses");
});