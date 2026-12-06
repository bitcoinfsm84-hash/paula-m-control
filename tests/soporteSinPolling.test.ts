import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  escucharSolicitudesSoporte,
  olvidarSolicitudesSoporte,
  solicitudesSoporteDedupe,
} from "../src/lib/solicitudesSoporte.ts";

/**
 * Ráfaga de `mis_solicitudes_soporte`.
 *
 * Causa medida: la campana se monta dos veces (header móvil + riel de
 * escritorio) y cada instancia tenía `setInterval(30 s)` → **4 POST/minuto**
 * a `/rest/v1/rpc/mis_solicitudes_soporte`.
 *
 * Estas pruebas fijan el arreglo: sin intervalos, y con una caché/promesa
 * compartida que hace que N campanas generen como máximo 1 consulta en vuelo
 * y 1 por minuto.
 */

const campana = readFileSync(
  new URL("../src/components/notificaciones/campana.tsx", import.meta.url),
  "utf8",
);
const soporteNube = readFileSync(
  new URL("../src/lib/soporteConsentimientoNube.ts", import.meta.url),
  "utf8",
);
const header = readFileSync(
  new URL("../src/components/layout/app-header.tsx", import.meta.url),
  "utf8",
);
const rail = readFileSync(
  new URL("../src/components/layout/rail-nav.tsx", import.meta.url),
  "utf8",
);

const middleware = readFileSync(
  new URL("../src/middleware.ts", import.meta.url),
  "utf8",
);
const authGate = readFileSync(
  new URL("../src/components/auth/AuthGate.tsx", import.meta.url),
  "utf8",
);
const sessionGuard = readFileSync(
  new URL("../src/components/auth/SessionGuard.tsx", import.meta.url),
  "utf8",
);
const perfilNube = readFileSync(
  new URL("../src/lib/perfilNube.ts", import.meta.url),
  "utf8",
);

/* -------------------------------------------------------------------------- */
/* Dedupe                                                                     */
/* -------------------------------------------------------------------------- */

function lectorDemo() {
  let llamadas = 0;
  const leer = async () => {
    llamadas += 1;
    await new Promise((resolver) => setTimeout(resolver, 5));
    return { ok: true, solicitudes: [{ id: `s-${llamadas}` }] };
  };
  return { leer, llamadas: () => llamadas };
}

test("cuatro campanas simultáneas generan una sola consulta", async () => {
  olvidarSolicitudesSoporte();
  const demo = lectorDemo();

  const resultados = await Promise.all([
    solicitudesSoporteDedupe(demo.leer),
    solicitudesSoporteDedupe(demo.leer),
    solicitudesSoporteDedupe(demo.leer),
    solicitudesSoporteDedupe(demo.leer),
  ]);

  assert.equal(demo.llamadas(), 1);
  for (const resultado of resultados) {
    assert.equal(resultado.ok, true);
    assert.deepEqual(resultado.solicitudes, [{ id: "s-1" }]);
  }
  assert.equal(
    resultados.filter((resultado) => !resultado.desdeCache).length,
    1,
    "sólo una debe venir de red",
  );
});

test("dentro del TTL no hay red; al vencer, sí", async () => {
  olvidarSolicitudesSoporte();
  let ahora = 1_000;
  const demo = lectorDemo();

  await solicitudesSoporteDedupe(demo.leer, { ahora: () => ahora });
  ahora += 30_000;
  await solicitudesSoporteDedupe(demo.leer, { ahora: () => ahora });
  assert.equal(demo.llamadas(), 1);

  ahora += 60_000;
  await solicitudesSoporteDedupe(demo.leer, { ahora: () => ahora });
  assert.equal(demo.llamadas(), 2);
});

test("forzar ignora la caché pero comparte la promesa", async () => {
  olvidarSolicitudesSoporte();
  const demo = lectorDemo();

  await solicitudesSoporteDedupe(demo.leer);
  await Promise.all([
    solicitudesSoporteDedupe(demo.leer, { forzar: true }),
    solicitudesSoporteDedupe(demo.leer, { forzar: true }),
  ]);
  assert.equal(demo.llamadas(), 2);
});

test("si la consulta falla se devuelve la última lista buena", async () => {
  olvidarSolicitudesSoporte();
  const demo = lectorDemo();
  await solicitudesSoporteDedupe(demo.leer);

  const caido = async (): Promise<{
    ok: boolean;
    solicitudes: Array<{ id: string }>;
    error?: string;
  }> => {
    throw new Error("sin red");
  };

  const resultado = await solicitudesSoporteDedupe(caido, { forzar: true });
  assert.equal(resultado.ok, false);
  assert.deepEqual(resultado.solicitudes, [{ id: "s-1" }]);
  assert.match(resultado.error ?? "", /sin red/);
});

test("las instancias se enteran de una lista nueva; al desuscribir no", async () => {
  olvidarSolicitudesSoporte();
  const demo = lectorDemo();
  const vistas: unknown[][] = [];
  const desuscribir = escucharSolicitudesSoporte<{ id: string }[]>((lista) => {
    vistas.push(lista);
  });

  await solicitudesSoporteDedupe(demo.leer);
  assert.deepEqual(vistas, [[{ id: "s-1" }]]);

  desuscribir();
  await solicitudesSoporteDedupe(demo.leer, { forzar: true });
  assert.equal(vistas.length, 1);
});

test("olvidar limpia caché y oyentes", async () => {
  olvidarSolicitudesSoporte();
  const demo = lectorDemo();
  await solicitudesSoporteDedupe(demo.leer);

  olvidarSolicitudesSoporte();
  await solicitudesSoporteDedupe(demo.leer);
  assert.equal(demo.llamadas(), 2);
});

/* -------------------------------------------------------------------------- */
/* Cableado del arreglo                                                       */
/* -------------------------------------------------------------------------- */

test("la campana ya no usa setInterval ni polling", () => {
  assert.doesNotMatch(campana, /setInterval/);
  assert.doesNotMatch(campana, /30_000|30000/);
  // Se refresca por eventos de visibilidad/foco y al abrir.
  assert.match(campana, /visibilitychange/);
  assert.match(campana, /"focus"/);
  assert.match(campana, /solicitudesSoporteDedupe/);
  assert.match(campana, /escucharSolicitudesSoporte/);
});

test("la RPC sólo sale de un lugar y una vez por definición", () => {
  assert.equal(
    (soporteNube.match(/mis_solicitudes_soporte/g) ?? []).length,
    1,
    "la RPC debería figurar una sola vez (en la lib)",
  );
  assert.doesNotMatch(
    campana,
    /mis_solicitudes_soporte/,
    "la campana no debe conocer el nombre de la RPC",
  );
  const usos = (campana.match(/listarSolicitudesSoporte/g) ?? []).length;
  assert.ok(
    usos >= 2,
    "la campana debe usar el lector por la caché (import + uso)",
  );
});

test("la campana sigue montada dos veces: por eso hace falta el dedupe", () => {
  assert.match(header, /CampanaNotificaciones/);
  assert.match(rail, /CampanaNotificaciones/);
});

/* -------------------------------------------------------------------------- */
/* F1 + F2 (se mantienen en el árbol)                                         */
/* -------------------------------------------------------------------------- */

test("F1: middleware y AuthGate siguen con los atajos", () => {
  assert.match(middleware, /MARGEN_SESION_MS\s*=\s*5\s*\*\s*60\s*\*\s*1000/);
  assert.match(middleware, /next-router-prefetch/);
  assert.match(middleware, /function sesionVigente/);
  assert.match(authGate, /usuarioSesionDedupe\(/);
  assert.match(authGate, /olvidarUsuarioSesion\(\)/);
});

test("F2: perfil sin upsert redundante y guarda del alta", () => {
  assert.match(perfilNube, /perfilYaSubido\(uid, huella\)/);
  assert.match(perfilNube, /marcarPerfilSubido\(uid, huella\)/);
  assert.match(sessionGuard, /yaAsegurado\(uid\)/);
  assert.match(sessionGuard, /marcarAsegurado\(uid\)/);
});
