import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ESTADOS_SOLICITUD,
  ETIQUETA_ESTADO,
  NOTAS_MAX,
  esEstadoSolicitud,
  normalizarNotas,
  notasCambiaron,
} from "../src/lib/solicitudEstado.ts";

/**
 * Contrato puro de estados/notas de solicitudes de acceso (Fase 84).
 *
 * No toca Supabase: valida la lista de estados, la normalización de notas y
 * la comparación que habilita el botón "Guardar nota".
 */

test("los estados son los cuatro de la tabla y no hay repetidos", () => {
  assert.deepEqual([...ESTADOS_SOLICITUD], [
    "nuevo",
    "contactado",
    "convertido",
    "descartado",
  ]);
  assert.equal(new Set(ESTADOS_SOLICITUD).size, ESTADOS_SOLICITUD.length);
  for (const estado of ESTADOS_SOLICITUD) {
    assert.ok(ETIQUETA_ESTADO[estado].length > 0);
  }
});

test("esEstadoSolicitud acepta sólo los valores válidos", () => {
  for (const estado of ESTADOS_SOLICITUD) {
    assert.equal(esEstadoSolicitud(estado), true);
  }
  assert.equal(esEstadoSolicitud("nuevo "), false, "no recorta solo");
  assert.equal(esEstadoSolicitud("NUEVO"), false);
  assert.equal(esEstadoSolicitud("perdido"), false);
  assert.equal(esEstadoSolicitud(null), false);
  assert.equal(esEstadoSolicitud(undefined), false);
  assert.equal(esEstadoSolicitud(1), false);
  assert.equal(esEstadoSolicitud({}), false);
});

test("normalizarNotas recorta, limpia vacíos y corta al tope", () => {
  assert.equal(normalizarNotas("  hola  "), "hola");
  assert.equal(normalizarNotas(""), null);
  assert.equal(normalizarNotas("   "), null);
  assert.equal(normalizarNotas(null), null);
  assert.equal(normalizarNotas(undefined), null);
  assert.equal(normalizarNotas(42), null);

  const larga = "x".repeat(NOTAS_MAX + 40);
  assert.equal(normalizarNotas(larga)?.length, NOTAS_MAX);
});

test("notasCambiaron compara ya normalizado", () => {
  assert.equal(notasCambiaron(null, ""), false);
  assert.equal(notasCambiaron(null, "   "), false);
  assert.equal(notasCambiaron("hola", " hola "), false);
  assert.equal(notasCambiaron("hola", ""), true);
  assert.equal(notasCambiaron(null, "algo"), true);
  assert.equal(notasCambiaron("uno", "dos"), true);
});
