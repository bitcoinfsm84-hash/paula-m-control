import { test } from "node:test";
import assert from "node:assert/strict";

import {
  normalizarContador,
  presentacionContador,
  precioTramoPeriodo,
} from "../src/lib/contadorPro.ts";

/**
 * Reglas de presentación del contador público: sin "0 esta semana" y sin
 * escasez inventada.
 */

function base(extra: Record<string, unknown> = {}) {
  return {
    cupos_asignados: 0,
    siguiente_cupo: 1,
    tramo: 1,
    tramo_etiqueta: "Lanzamiento 1–20",
    tope_tramo: 20,
    precio_ars: 15000,
    altas_7d: 0,
    altas_total: 0,
    ...extra,
  };
}

test("normaliza la respuesta pública del contador", () => {
  const contador = normalizarContador(base());
  assert.ok(contador);
  if (!contador) return;
  assert.equal(contador.cuposAsignados, 0);
  assert.equal(contador.siguienteCupo, 1);
  assert.equal(contador.tramoEtiqueta, "Lanzamiento 1–20");
  assert.equal(contador.precioArs, 15000);
  assert.equal(contador.topeTramo, 20);
});

test("sin contador no se muestra nada", () => {
  const presentacion = presentacionContador(null);
  assert.equal(presentacion.mostrar, false);
  assert.equal(presentacion.titulo, "");
  assert.equal(presentacion.ritmo, null);
  assert.equal(presentacion.escasez, null);
});

test("arranque en cero: lanzamiento, sin ritmo ni escasez", () => {
  const presentacion = presentacionContador(normalizarContador(base()));
  assert.equal(presentacion.mostrar, true);
  assert.equal(presentacion.titulo, "Cupos de lanzamiento abiertos");
  assert.match(presentacion.detalle, /15\.000/);
  assert.equal(presentacion.ritmo, null);
  assert.equal(presentacion.escasez, null);
  assert.doesNotMatch(
    `${presentacion.titulo} ${presentacion.detalle} ${presentacion.ritmo ?? ""}`,
    /0 altas|0 esta semana/i,
  );
});

test("primeros cupos: acumulado sin ritmo semanal", () => {
  const presentacion = presentacionContador(
    normalizarContador(
      base({ cupos_asignados: 3, siguiente_cupo: 4, altas_7d: 9 }),
    ),
  );
  assert.equal(presentacion.titulo, "Ya son 3 comercios Pro");
  assert.equal(presentacion.ritmo, null);
  assert.equal(presentacion.escasez, null);
});

test("con volumen, el ritmo aparece solo desde 3 altas", () => {
  const sinRitmo = presentacionContador(
    normalizarContador(
      base({ cupos_asignados: 10, siguiente_cupo: 11, altas_7d: 2 }),
    ),
  );
  assert.equal(sinRitmo.ritmo, null);

  const conRitmo = presentacionContador(
    normalizarContador(
      base({ cupos_asignados: 10, siguiente_cupo: 11, altas_7d: 5 }),
    ),
  );
  assert.equal(conRitmo.ritmo, "5 altas esta semana");
});

test("la escasez solo aparece con 5 o menos lugares", () => {
  const conEscasez = presentacionContador(
    normalizarContador(
      base({ cupos_asignados: 18, siguiente_cupo: 19, altas_7d: 4 }),
    ),
  );
  assert.equal(conEscasez.escasez, "Quedan 2 cupos en este tramo");
  assert.equal(conEscasez.restantesTramo, 2);

  const sinEscasez = presentacionContador(
    normalizarContador(
      base({ cupos_asignados: 10, siguiente_cupo: 11, altas_7d: 4 }),
    ),
  );
  assert.equal(sinEscasez.escasez, null);
  assert.equal(sinEscasez.restantesTramo, 10);
});

test("61+ usa tarifa estándar y no inventa escasez", () => {
  const presentacion = presentacionContador(
    normalizarContador({
      cupos_asignados: 61,
      siguiente_cupo: 62,
      tramo: 4,
      tramo_etiqueta: "Estándar 61+",
      tope_tramo: null,
      precio_ars: 35000,
      altas_7d: 8,
      altas_total: 61,
    }),
  );
  assert.equal(presentacion.titulo, "Tarifa estándar");
  assert.match(presentacion.detalle, /35\.000/);
  assert.equal(presentacion.escasez, null);
  assert.equal(presentacion.restantesTramo, null);
  assert.equal(presentacion.ritmo, "8 altas esta semana");
});

test("un contador incompleto no se muestra", () => {
  assert.equal(normalizarContador(null), null);
  assert.equal(normalizarContador({}), null);
  assert.equal(normalizarContador(base({ precio_ars: null })), null);
  assert.equal(normalizarContador(base({ tramo: 9 })), null);
  assert.equal(normalizarContador(base({ siguiente_cupo: 0 })), null);
});

test("precio del período: meses y descuento del plazo", () => {
  assert.equal(precioTramoPeriodo(15000, 30, {}), 15000);
  assert.equal(precioTramoPeriodo(15000, 90, { 90: 0.05 }), 42750);
  assert.equal(precioTramoPeriodo(20000, 365, { 365: 0.15 }), 204000);
  assert.equal(precioTramoPeriodo(0, 30, {}), 0);
  assert.equal(precioTramoPeriodo(15000, 0, {}), 0);
  assert.equal(precioTramoPeriodo(15000, 90, { 90: 2 }), 2250);
});
