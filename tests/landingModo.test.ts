import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { LANDING_VACIA, normalizarLandingConfig } from "../src/lib/landing.ts";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("LandingConfig.modo es requerido y se normaliza a día/noche", () => {
  assert.equal(LANDING_VACIA.modo, "dia");
  assert.equal(normalizarLandingConfig({}).modo, "dia");
  assert.equal(normalizarLandingConfig({ modo: "noche" }).modo, "noche");
  assert.equal(normalizarLandingConfig({ modo: "dia" }).modo, "dia");
});

test("landingNube manda y lee el modo de la landing", () => {
  const nube = leer("src/lib/landingNube.ts");

  assert.match(nube, /modo: limpia\.modo/);
  assert.match(nube, /modo: texto\(fila\.modo\) === "noche" \? "noche" : "dia"/);
});

test("la migración 106 agrega landing_modo con fallback al catálogo", () => {
  const sql = leer(
    "supabase/migrations/20270141120000_landing_modo_disenos.sql",
  );
  const espejo = leer("supabase/sql/fase106-landing-modo-disenos.sql");

  assert.equal(sql.trim(), espejo.trim());
  assert.match(sql, /add column if not exists landing_modo text/);
  assert.match(
    sql,
    /check \(landing_modo is null or landing_modo in \('dia', 'noche'\)\)/,
  );
  assert.match(sql, /landing_modo = case/);
  assert.match(
    sql,
    /when p_config->>'modo' in \('dia', 'noche'\) then p_config->>'modo'/,
  );
  assert.match(
    sql,
    /else n\.landing_modo/,
  );
  assert.equal(
    (
      sql.match(
        /coalesce\(v_fila\.landing_modo, v_fila\.modo_catalogo, 'dia'\)/g,
      ) ?? []
    ).length,
    2,
  );
  assert.match(sql, /notify pgrst, 'reload schema';/);
});

test("el visitante alterna día/noche solo en memoria, sin persistir", () => {
  const wrapper = leer("src/components/landing/landing-con-modo.tsx");

  assert.match(wrapper, /^"use client";/m);
  assert.match(wrapper, /useState<"dia" \| "noche">/);
  assert.match(wrapper, /landing\.modo \?\? "dia"/);
  assert.match(wrapper, /aria-label="Cambiar entre día y noche"/);
  assert.match(wrapper, /setModo\("dia"\)/);
  assert.match(wrapper, /setModo\("noche"\)/);
  assert.doesNotMatch(
    wrapper,
    /localStorage\.|sessionStorage\.|from "@\/lib\/supabase|\.rpc\(/i,
  );
});

test("la landing pública usa el wrapper y arranca desde el modo del dueño", () => {
  const slug = leer("src/app/[slug]/page.tsx");

  assert.match(slug, /<LandingConModo/);
  assert.match(slug, /landing=\{landing\}/);
  assert.doesNotMatch(slug, /modo=\{landing\.modo\}/);
});
