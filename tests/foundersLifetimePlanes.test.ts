import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  LIMITE_ILIMITADO,
  evaluarSuscripcion,
  puedeInvitarRol,
  type Suscripcion,
} from "../src/lib/suscripcion.ts";
import { limiteProductosDeSuscripcion } from "../src/lib/planPro.ts";
import {
  disenosPermitidos,
  planLiberaLanding,
  temasPermitidos,
} from "../src/lib/landingTemas.ts";
import { PLANES_COMERCIALES } from "../src/lib/planesComerciales.ts";

/**
 * Founder/Lifetime conserva acceso completo aunque su plan_id apunte a
 * Freemium: sin vencimiento, sin tope de equipo, catálogo >= 1.000 y landing
 * con todos los temas/diseños.
 */

const freemium = PLANES_COMERCIALES[0];

const founder: Suscripcion = {
  negocioId: "11111111-1111-4111-8111-111111111111",
  nombreNegocio: "Founder Boutique",
  plan: {
    id: "22222222-2222-4222-8222-222222222222",
    codigo: "freemium",
    nombre: "Freemium",
    precioUsd: 0,
    limiteEmpleados: freemium.limiteEmpleados,
    limiteRevendedores: freemium.limiteRevendedores,
    limiteProductos: freemium.limiteProductos,
    liberaLanding: false,
    temasLanding: ["libreta"],
    disenosLanding: ["clasico"],
    diasDuracion: 30,
    esGratis: true,
  },
  esLifetime: true,
  limitesIlimitados: true,
  estado: "activo",
  estadoEfectivo: "activo",
  fechaInicio: "2026-01-01T00:00:00.000Z",
  fechaVencimiento: "2020-01-01T00:00:00.000Z",
  saldoDisponible: 0,
  diasRestantes: 0,
  vencida: false,
  bloqueada: false,
  motivo: "ok",
  uso: { administradores: 1, empleados: 0, revendedores: 0 },
  limites: {
    empleados: LIMITE_ILIMITADO,
    revendedores: LIMITE_ILIMITADO,
    productos: LIMITE_ILIMITADO,
  },
  consultadoEn: "2026-12-06T00:00:00.000Z",
};

test("un Founder con plan Freemium no se bloquea por fecha ni por saldo", () => {
  const evaluado = evaluarSuscripcion({
    estado: founder.estado,
    fechaVencimiento: founder.fechaVencimiento,
    saldoDisponible: founder.saldoDisponible,
    esLifetime: true,
    esGratis: true,
  });
  assert.equal(evaluado.bloqueada, false);
  assert.equal(evaluado.motivo, "ok");
  assert.equal(evaluado.estadoEfectivo, "activo");
});

test("un Founder conserva equipo sin tope por encima de Premium", () => {
  const empleado = puedeInvitarRol(founder, "empleado");
  const revendedor = puedeInvitarRol(founder, "revendedor");
  assert.equal(empleado.permitido, true);
  assert.equal(revendedor.permitido, true);
  assert.equal(empleado.limite, LIMITE_ILIMITADO);
  assert.equal(revendedor.limite, LIMITE_ILIMITADO);
  assert.ok(empleado.limite > 10);
  assert.ok(revendedor.limite > 10);
});

test("un Founder conserva catálogo sin tope, como el trigger SQL", () => {
  assert.ok(limiteProductosDeSuscripcion(founder) >= 1_000);
  assert.equal(limiteProductosDeSuscripcion(founder), LIMITE_ILIMITADO);
});

test("un Founder tiene landing liberada y todos los temas/diseños", () => {
  assert.equal(planLiberaLanding(founder.plan, true), true);
  assert.equal(temasPermitidos(founder.plan, true).length, 12);
  assert.equal(disenosPermitidos(founder.plan, true).length, 4);
  // Aun sin el flag explícito, el plan Freemium no libera: el Founder sí.
  assert.equal(planLiberaLanding(founder.plan, false), false);
});

test("el SQL fase98 respeta es_lifetime en panel, trigger y landing", () => {
  const sql = readFileSync(
    new URL("../supabase/sql/fase98-planes-freemium-pro-premium.sql", import.meta.url),
    "utf8",
  ).toLowerCase();

  assert.match(sql, /v_es_lifetime := coalesce\(v_susc\.es_lifetime, false\)/);
  assert.match(sql, /if coalesce\(v_es_lifetime, false\) then\s+return new;/);
  assert.match(sql, /v_es_lifetime or coalesce\(v_plan\.libera_landing, false\)/);
  assert.match(sql, /when v_es_lifetime then\s+1000/);
  assert.match(sql, /when v_es_lifetime then\s+2147483647/);
  assert.match(sql, /if not coalesce\(v_es_lifetime, false\)/);
  assert.match(sql, /v_es_lifetime or v_es_gratis then 0/);
  assert.match(sql, /saldo_acreditado/);
  assert.match(sql, /billetera_movimientos/);
});
