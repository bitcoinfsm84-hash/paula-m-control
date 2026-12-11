import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * F — documentación y comentarios del puente con GADU Turnos.
 *
 * Protege que las variables, el orden de migraciones y el mínimo de la columna
 * queden escritos para quien despliega. No toca `.env.local` ni SQL remoto.
 */

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

const envExample = leer(".env.example");
const deploy = leer("DEPLOY.md");
const readme = leer("README.md");
const puente = leer("src/lib/puenteTurnos.ts");
const sql109 = leer("supabase/sql/fase109-puente-turnos-landing.sql");

test(".env.example declara las dos URLs opcionales sin valores", () => {
  assert.match(envExample, /NEXT_PUBLIC_GADU_TURNOS_URL=\s*(?:\r?\n|$)/);
  assert.match(
    envExample,
    /NEXT_PUBLIC_GADU_TURNOS_SUPERADMIN_URL=\s*(?:\r?\n|$)/,
  );
  assert.match(envExample, /Debe empezar con https:\/\//);
});

test("DEPLOY y README documentan variables, orden 109 → 115 y mínimo 12", () => {
  for (const doc of [deploy, readme]) {
    assert.match(doc, /NEXT_PUBLIC_GADU_TURNOS_URL/);
    assert.match(doc, /NEXT_PUBLIC_GADU_TURNOS_SUPERADMIN_URL/);
    assert.match(doc, /109/);
    assert.match(doc, /115/);
    assert.match(doc, /12 y 500/);
  }
});

test("el encabezado del puente describe sessionStorage, no localStorage", () => {
  assert.match(puente, /Se guardan en `sessionStorage`/);
  assert.doesNotMatch(puente, /Se guardan en `localStorage`/);
  assert.match(puente, /limpiarPuenteTodo/);
});

test("la 109 mantiene el CHECK de longitud 12–500", () => {
  assert.match(
    sql109,
    /char_length\(landing_url_turnos\) between 12 and 500/,
  );
});
