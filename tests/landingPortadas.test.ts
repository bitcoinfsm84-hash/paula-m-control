import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { LANDING_VACIA, normalizarLandingConfig } from "../src/lib/landing.ts";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("LandingConfig admite portada móvil y la normaliza", () => {
  assert.equal(LANDING_VACIA.portadaMovilUrl, "");
  assert.equal(
    normalizarLandingConfig({
      portadaUrl: "https://cdn.test/pc.jpg",
      portadaMovilUrl: "https://cdn.test/movil.jpg",
    }).portadaMovilUrl,
    "https://cdn.test/movil.jpg",
  );
  assert.equal(
    normalizarLandingConfig({ portadaMovilUrl: "data:image/jpeg;base64,xx" })
      .portadaMovilUrl,
    "",
  );
});

test("PortadaLanding usa picture y fallback móvil ↔ PC", () => {
  const fuente = leer("src/components/landing/portada-landing.tsx");

  assert.match(fuente, /<picture>/);
  assert.match(fuente, /media="\(max-width: 640px\)"/);
  assert.match(fuente, /const principal = \(pc \|\| movil \|\| ""\)/);
  assert.match(fuente, /const paraMovil = \(movil \|\| principal\)/);
});

test("los seis héroes usan la portada como fondo", () => {
  const view = leer("src/components/landing/landing-publica-view.tsx");
  const cantidad = (view.match(/<FondoHeroe/g) ?? []).length;

  assert.equal(cantidad, 6);
  assert.equal((view.match(/<PortadaLanding/g) ?? []).length, 1);
  assert.match(view, /portadaMovil: string/);
  assert.match(view, /portadaMovil = landing\.portadaMovilUrl \|\| landing\.portadaUrl/);
});

test("el editor recorta con Canvas y sube recién al confirmar", () => {
  const editor = leer("src/components/landing/portada-editor.tsx");

  assert.match(editor, /canvas/);
  assert.match(editor, /onPointerDown/);
  assert.match(editor, /type="range"/);
  assert.match(editor, /Rotar 90°/);
  assert.match(editor, /Aplicar recorte/);
  assert.match(editor, /1600 × 900/);
  assert.match(editor, /1080 × 1350/);
  assert.match(editor, /subirImagenLanding\(archivo, negocioId\)/);
});

test("SQL y migración de portadas quedan espejados", () => {
  const sql = leer("supabase/sql/fase105-portadas-adaptativas.sql");
  const migracion = leer(
    "supabase/migrations/20270141110000_portadas_adaptativas.sql",
  );

  assert.equal(sql, migracion);
  assert.match(sql, /landing_portada_movil_url/);
  assert.match(sql, /p_config->>'portada_movil_url'/);
  assert.match(sql, /notify pgrst, 'reload schema';/);
});
