import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  DISENOS_LANDING,
  OPCIONES_DISENO_LANDING,
  disenosPermitidos,
} from "../src/lib/landingTemas.ts";
import { DISENOS_LANDING_PREMIUM } from "../src/lib/planesComerciales.ts";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("Tienda y Web / Servicios están tipados como diseños", () => {
  assert.ok(DISENOS_LANDING.includes("tienda"));
  assert.ok(DISENOS_LANDING.includes("web"));
  assert.ok(OPCIONES_DISENO_LANDING.some((opcion) => opcion.id === "tienda"));
  assert.ok(OPCIONES_DISENO_LANDING.some((opcion) => opcion.id === "web"));
  assert.ok(DISENOS_LANDING_PREMIUM.includes("tienda"));
  assert.ok(DISENOS_LANDING_PREMIUM.includes("web"));
});

test("Founder recibe todos los diseños y Pro conserva dos", () => {
  assert.equal(disenosPermitidos(null, true).length, DISENOS_LANDING.length);
  assert.deepEqual(
    disenosPermitidos({ disenosLanding: ["clasico", "editorial"] }),
    ["clasico", "editorial"],
  );
  assert.deepEqual(
    disenosPermitidos({ disenosLanding: DISENOS_LANDING_PREMIUM }),
    [...DISENOS_LANDING_PREMIUM],
  );
});

test("los diseños nuevos tienen render propio y no caen en Clásico", () => {
  const view = leer("src/components/landing/landing-publica-view.tsx");

  assert.match(view, /function Tienda\(/);
  assert.match(view, /function WebServicios\(/);
  assert.match(view, /diseno === "tienda"/);
  assert.match(view, /diseno === "web"/);
  assert.match(view, /Productos destacados/);
  assert.match(view, /WebServicios/);
});

test("SQL y migración de variantes/diseños quedan espejados", () => {
  const sql = leer("supabase/sql/fase104-landing-variantes-disenos.sql");
  const migracion = leer(
    "supabase/migrations/20270141100000_landing_variantes_disenos.sql",
  );

  assert.equal(sql, migracion);
  assert.match(sql, /landing_tema_variante/);
  assert.match(sql, /"tienda"/);
  assert.match(sql, /"web"/);
  assert.match(sql, /notify pgrst, 'reload schema';/);
});
