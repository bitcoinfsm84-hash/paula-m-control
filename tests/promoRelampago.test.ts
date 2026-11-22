import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  cuentaRegresiva,
  fechaFinPromo,
  mensajePromoSugerido,
  normalizarMensajePromo,
  puedeGestionarPromo,
  promoVigente,
} from "../src/lib/promoRelampago.ts";

const DIA = 24 * 60 * 60 * 1000;

test("el editor sólo habilita a la dueña/admin", () => {
  assert.equal(puedeGestionarPromo(true), true);
  assert.equal(puedeGestionarPromo(false), false);
});

test("la duración calcula un cierre futuro y estable", () => {
  const ahora = Date.UTC(2026, 10, 22, 12, 0, 0);
  assert.equal(
    fechaFinPromo(3, ahora),
    new Date(ahora + 3 * DIA).toISOString(),
  );
  assert.equal(
    fechaFinPromo(99, ahora),
    new Date(ahora + 7 * DIA).toISOString(),
  );
});

test("el mensaje por defecto respeta singular y plural", () => {
  assert.equal(
    mensajePromoSugerido(1),
    "Promoción válida por 1 día hasta agotar stock.",
  );
  assert.equal(
    mensajePromoSugerido(3),
    "Promoción válida por 3 días hasta agotar stock.",
  );
  assert.equal(
    normalizarMensajePromo("<b>  Últimas unidades  </b>", 2),
    "Últimas unidades",
  );
  assert.equal(
    normalizarMensajePromo("", 2),
    "Promoción válida por 2 días hasta agotar stock.",
  );
});

test("el contador desglosa días, horas, minutos y segundos", () => {
  const ahora = Date.UTC(2026, 10, 22, 12, 0, 0);
  const fin = new Date(ahora + 3 * DIA + 4 * 3600000 + 5 * 60000 + 6000);
  const cuenta = cuentaRegresiva(fin, ahora);
  assert.equal(cuenta.vencida, false);
  assert.equal(cuenta.dias, 3);
  assert.equal(cuenta.horas, 4);
  assert.equal(cuenta.minutos, 5);
  assert.equal(cuenta.segundos, 6);
  assert.equal(cuenta.texto, "3d 04:05:06");
});

test("el contador vence exactamente a cero", () => {
  const ahora = Date.UTC(2026, 10, 22, 12, 0, 0);
  const cuenta = cuentaRegresiva(new Date(ahora), ahora);
  assert.equal(cuenta.vencida, true);
  assert.equal(cuenta.dias, 0);
  assert.equal(cuenta.horas, 0);
  assert.equal(cuenta.minutos, 0);
  assert.equal(cuenta.segundos, 0);
  assert.equal(cuenta.texto, "00:00:00");
});

test("la promo se oculta al vencer, sin stock o apagada", () => {
  const ahora = Date.UTC(2026, 10, 22, 12, 0, 0);
  const base = {
    activa: true,
    terminaEn: new Date(ahora + DIA).toISOString(),
    producto: {
      id: "p1",
      nombre: "Producto",
      categoria: null,
      descripcion: null,
      precio_venta: 1000,
      stock_actual: 2,
      imagen_url: null,
    },
  };
  assert.equal(promoVigente(base, ahora), true);
  assert.equal(promoVigente({ ...base, activa: false }, ahora), false);
  assert.equal(
    promoVigente(
      { ...base, producto: { ...base.producto, stock_actual: 0 } },
      ahora,
    ),
    false,
  );
  assert.equal(
    promoVigente(
      { ...base, terminaEn: new Date(ahora - 1000).toISOString() },
      ahora,
    ),
    false,
  );
});

test("la migración restringe la tabla a la dueña/admin", () => {
  const sql = readFileSync(
    new URL(
      "../supabase/migrations/20270114000000_promo_relampago.sql",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(sql, /create table if not exists public\.promociones_relampago/);
  assert.match(sql, /promociones_relampago_admin/);
  assert.match(sql, /public\.es_admin_negocio\(negocio_id\)/);
  assert.match(sql, /catalogo_promo_activa/);
  assert.doesNotMatch(sql, /es_miembro_negocio/);
});
