import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  DISENOS_LANDING,
  OPCIONES_DISENO_LANDING,
  disenosPermitidos,
} from "../src/lib/landingTemas.ts";
import {
  DISENOS_LANDING_PREMIUM,
  DISENOS_LANDING_PRO,
} from "../src/lib/planesComerciales.ts";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("los tres diseños nuevos están tipados y Pro/Premium los reciben según plan", () => {
  for (const id of ["profesionales", "turnos", "inmobiliaria"] as const) {
    assert.ok(DISENOS_LANDING.includes(id), id);
    assert.ok(
      OPCIONES_DISENO_LANDING.some((opcion) => opcion.id === id),
      `${id} sin opción`,
    );
    assert.ok(DISENOS_LANDING_PREMIUM.includes(id), `${id} falta en Premium`);
  }
  // `minimal` se retiró de listas y opciones.
  assert.ok(!(DISENOS_LANDING as readonly string[]).includes("minimal"));
  assert.ok(
    !OPCIONES_DISENO_LANDING.some(
      (opcion) => (opcion.id as string) === "minimal",
    ),
  );

  assert.deepEqual(DISENOS_LANDING_PRO, [
    "clasico",
    "editorial",
    "profesionales",
  ]);
  assert.ok(DISENOS_LANDING_PRO.includes("profesionales"));
  assert.ok(!DISENOS_LANDING_PRO.includes("turnos"));
  assert.ok(!DISENOS_LANDING_PRO.includes("inmobiliaria"));
  assert.equal(DISENOS_LANDING_PREMIUM.length, 8);
  assert.deepEqual([...DISENOS_LANDING_PREMIUM], [...DISENOS_LANDING]);
});

test("Founder recibe todos los diseños y los planes respetan sus listas", () => {
  assert.equal(disenosPermitidos(null, true).length, DISENOS_LANDING.length);
  assert.deepEqual(disenosPermitidos(null), ["clasico"]);
  assert.deepEqual(
    disenosPermitidos({ disenosLanding: DISENOS_LANDING_PRO }),
    [...DISENOS_LANDING_PRO],
  );
  assert.deepEqual(
    disenosPermitidos({ disenosLanding: DISENOS_LANDING_PREMIUM }),
    [...DISENOS_LANDING_PREMIUM],
  );
});

test("los diseños nuevos tienen render propio y no caen en Clásico", () => {
  const view = leer("src/components/landing/landing-publica-view.tsx");

  assert.match(view, /function Profesionales\(/);
  assert.match(view, /function Turnos\(/);
  assert.match(view, /function Inmobiliaria\(/);
  assert.match(view, /diseno === "profesionales"/);
  assert.match(view, /diseno === "turnos"/);
  assert.match(view, /diseno === "inmobiliaria"/);
  assert.doesNotMatch(view, /function Minimal\(/);
  assert.doesNotMatch(view, /diseno === "minimal"/);
  assert.doesNotMatch(view, /"minimal"/);

  // Inmobiliaria: el CTA de catálogo vive en la sección, no sobre la foto.
  const inmobiliaria = view.slice(
    view.indexOf("function Inmobiliaria"),
    view.indexOf("function Servicios"),
  );
  assert.match(inmobiliaria, /Propiedades destacadas/);
  assert.ok(
    inmobiliaria.indexOf("Propiedades destacadas") <
      inmobiliaria.indexOf("<BotonCatalogo"),
    "el CTA de catálogo debe ir después del título de la sección",
  );
  // Turnos: el CTA de reservas es visible en todas las pantallas (sin hidden sm:inline-flex).
  const turnos = view.slice(
    view.indexOf("function Turnos"),
    view.indexOf("function Inmobiliaria"),
  );
  assert.match(turnos, /BotonReserva/);
  assert.ok(
    !/hidden[^"]*sm:inline-flex/.test(turnos),
    "el CTA de reservas NO debe llevar hidden sm:inline-flex",
  );
});

test("CSS y opciones ya no hablan de minimal", () => {
  const css = leer("src/app/globals.css");
  assert.doesNotMatch(css, /data-diseno="minimal"/);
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

test("la migración nueva actualiza planes y limpia minimal", () => {
  const sql = leer(
    "supabase/migrations/20270141120000_landing_modo_disenos.sql",
  );
  const espejo = leer("supabase/sql/fase106-landing-modo-disenos.sql");

  assert.equal(sql.trim(), espejo.trim());
  assert.match(sql, /profesionales/);
  assert.match(sql, /turnos/);
  assert.match(sql, /inmobiliaria/);
  assert.match(sql, /where codigo = 'pro'/);
  assert.match(sql, /where codigo = 'premium'/);
  assert.match(sql, /landing_diseno = 'clasico'/);
  assert.match(sql, /landing_diseno = 'minimal'/);
  assert.match(sql, /notify pgrst, 'reload schema';/);
  assert.doesNotMatch(sql, /'minimal',/);

  // El panel de suscripción también debe devolver los 8 diseños a Founder.
  const panel = sql.slice(
    sql.indexOf("create or replace function public.f4_panel_suscripcion_json"),
  );
  assert.match(panel, /"profesionales"/);
  assert.match(panel, /"inmobiliaria"/);
  assert.doesNotMatch(panel, /"minimal"/);
});
