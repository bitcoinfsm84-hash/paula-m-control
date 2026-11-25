import { test } from "node:test";
import assert from "node:assert/strict";

import {
  hayNovedades,
  novedadesVacias,
  parseNovedades,
  totalNovedades,
} from "../src/lib/novedadesSuperadmin.ts";

/**
 * Novedades del Superadmin (Fase 88).
 *
 * Normaliza la RPC `admin_novedades()` y calcula el badge sin confiar en datos
 * raros de la nube.
 */

const RESPUESTA = {
  ok: true,
  dias: 7,
  negocios: 2,
  usuarios: 3,
  empleadas: 1,
  revendedoras: 4,
  leads_nuevos: 5,
  leads_pendientes: 6,
  leads_convertidos: 2,
  ultimos: [
    {
      id: 10,
      accion: "miembro_alta",
      entidad_email: "ana@ejemplo.com",
      creado_en: "2026-11-25T12:00:00.000Z",
    },
    { id: 9, accion: "lead_alta", entidad_email: null, creado_en: null },
  ],
};

test("parsea la respuesta de admin_novedades", () => {
  const novedades = parseNovedades(RESPUESTA);
  assert.ok(novedades);
  assert.equal(novedades.negocios, 2);
  assert.equal(novedades.usuarios, 3);
  assert.equal(novedades.empleadas, 1);
  assert.equal(novedades.revendedoras, 4);
  assert.equal(novedades.leadsNuevos, 5);
  assert.equal(novedades.leadsPendientes, 6);
  assert.equal(novedades.leadsConvertidos, 2);
  assert.equal(novedades.ultimos.length, 2);
  assert.equal(novedades.ultimos[0]?.entidadEmail, "ana@ejemplo.com");
  assert.equal(novedades.ultimos[1]?.entidadEmail, null);
});

test("devuelve null si la RPC no está disponible o no es superadmin", () => {
  assert.equal(parseNovedades(null), null);
  assert.equal(parseNovedades(undefined), null);
  assert.equal(parseNovedades("texto"), null);
  assert.equal(parseNovedades({}), null);
  assert.equal(
    parseNovedades({ ok: false, motivo: "no_superadmin" }),
    null,
  );
});

test("sanea contadores inválidos y limita los últimos a 5", () => {
  const novedades = parseNovedades({
    ok: true,
    dias: "7",
    negocios: -2,
    usuarios: "3",
    empleadas: 1.9,
    revendedoras: Number.NaN,
    leads_nuevos: 0,
    leads_pendientes: 1,
    leads_convertidos: 0,
    ultimos: Array.from({ length: 9 }, (_, indice) => ({
      id: indice + 1,
      accion: "usuario_alta",
    })),
  });
  assert.ok(novedades);
  assert.equal(novedades.negocios, 0);
  assert.equal(novedades.usuarios, 3);
  assert.equal(novedades.empleadas, 1);
  assert.equal(novedades.revendedoras, 0);
  assert.equal(novedades.ultimos.length, 5);
});

test("total y hayNovedades consideran altas y leads pendientes", () => {
  const vacias = novedadesVacias();
  assert.equal(totalNovedades(vacias), 0);
  assert.equal(hayNovedades(vacias), false);

  const conPendientes = { ...vacias, leadsPendientes: 1 };
  assert.equal(totalNovedades(conPendientes), 0);
  assert.equal(hayNovedades(conPendientes), true);

  const conAltas = { ...vacias, negocios: 1, usuarios: 2 };
  assert.equal(totalNovedades(conAltas), 3);
  assert.equal(hayNovedades(conAltas), true);
});
