import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { IDS_CATALOGO } from "../src/lib/paletas.ts";
import { TEMAS_CATALOGO } from "../src/lib/temaCatalogo.ts";
import {
  PALETAS_HABILITADAS_CATALOGO,
  esPaletaHabilitadaCatalogo,
  estadoPuenteCatalogo,
  etiquetaPaleta,
  listaPaletasCatalogo,
} from "../src/lib/puenteCatalogo.ts";

/**
 * Puente apariencia → catálogo (Opción A, sin SQL).
 *
 * La paleta de la libreta es por dispositivo; el tema del catálogo es del
 * negocio y hoy sólo admite 5 valores. Estas pruebas fijan esa frontera:
 * qué se puede aplicar, qué se explica y qué jamás debería habilitarse sin
 * una migración.
 */

const perfil = readFileSync(
  new URL("../src/app/perfil/page.tsx", import.meta.url),
  "utf8",
);
const cuenta = readFileSync(
  new URL("../src/app/cuenta/page.tsx", import.meta.url),
  "utf8",
);

test("el catálogo sigue limitado a las 5 paletas de la base", () => {
  assert.equal(IDS_CATALOGO.length, 5);
  assert.equal(PALETAS_HABILITADAS_CATALOGO.length, 5);
  assert.deepEqual(
    PALETAS_HABILITADAS_CATALOGO.map((paleta) => paleta.id),
    TEMAS_CATALOGO.map((tema) => tema.id),
  );
  assert.equal(listaPaletasCatalogo(), "Libreta, Noir, Tinta, Rosé o Bosque");
});

test("reconoce sólo las paletas habilitadas", () => {
  for (const id of ["libreta", "noir", "tinta", "rose", "bosque"]) {
    assert.equal(esPaletaHabilitadaCatalogo(id), true, `${id} debería estar`);
  }
  for (const id of ["fucsia", "violeta", "aurora", "sunset", "viola", "neon"]) {
    assert.equal(esPaletaHabilitadaCatalogo(id), false, `${id} no debería estar`);
  }
});

test("etiqueta cualquier paleta, incluso las no habilitadas", () => {
  assert.equal(etiquetaPaleta("fucsia"), "Fucsia");
  assert.equal(etiquetaPaleta("aurora"), "Aurora");
  assert.equal(etiquetaPaleta("tinta"), "Tinta");
  assert.equal(etiquetaPaleta("neon"), "neon");
  assert.equal(etiquetaPaleta(null), "la libreta");
});

test("una paleta fuera del catálogo explica el motivo", () => {
  const fucsia = estadoPuenteCatalogo("fucsia", "libreta");
  assert.equal(fucsia.estado, "no_habilitada");
  assert.equal(fucsia.label, "Fucsia");
  assert.match(fucsia.detalle, /«Fucsia» todavía no está habilitada/);
  assert.match(fucsia.detalle, /este dispositivo/);
  // No promete lo que la base no acepta.
  assert.doesNotMatch(fucsia.detalle, /aplicar/i);

  const aurora = estadoPuenteCatalogo("aurora", "libreta");
  assert.equal(aurora.estado, "no_habilitada");
});

test("si el catálogo ya usa esa paleta, lo dice", () => {
  const estado = estadoPuenteCatalogo("libreta", "libreta");
  assert.equal(estado.estado, "ya_aplicado");
  assert.match(estado.detalle, /ya usa «Libreta»/);
});

test("con una paleta habilitada distinta propone el cambio", () => {
  const estado = estadoPuenteCatalogo("tinta", "libreta");
  assert.equal(estado.estado, "disponible");
  if (estado.estado !== "disponible") return;
  assert.equal(estado.tema, "tinta");
  assert.equal(estado.label, "Tinta");
  assert.equal(estado.actual, "Libreta");
});

test("las 5 habilitadas se pueden aplicar cuando el catálogo usa otra", () => {
  for (const id of ["libreta", "noir", "tinta", "rose", "bosque"]) {
    const actual = id === "libreta" ? "noir" : "libreta";
    const estado = estadoPuenteCatalogo(id, actual);
    assert.equal(estado.estado, "disponible", `${id} debería ser aplicable`);
  }
});

test("el perfil aclara el alcance y ofrece el puente sólo a la dueña", () => {
  assert.match(perfil, /estadoPuenteCatalogo/);
  assert.match(perfil, /listaPaletasCatalogo/);
  assert.match(perfil, /sólo para este dispositivo/);
  assert.match(perfil, /Llevar el tema al catálogo público/);
  // La escritura usa el flujo existente (sin SQL nuevo).
  assert.match(perfil, /actualizarNegocio\(\{/);
  assert.match(perfil, /temaCatalogo: puente\.tema/);
  // Sólo la dueña puede tocar el negocio.
  assert.match(perfil, /\{esAdmin \? \(/);
  // El botón sólo aparece cuando el puente está disponible.
  assert.match(perfil, /puente\.estado === "disponible"/);
});

test("la cuenta también aclara que el tema es por dispositivo", () => {
  assert.match(cuenta, /sólo para este/);
  assert.match(cuenta, /catálogo público usa el tema del negocio/);
});

test("el puente no crea migraciones ni toca SQL", () => {
  const texto = readFileSync(
    new URL("../src/lib/puenteCatalogo.ts", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(texto, /supabase|\.sql|migration/i);
});
