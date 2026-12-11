import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * C1 — contexto de GADU Turnos en el login.
 *
 * El repo no tiene runner DOM: este test protege el cableado del componente
 * (origen sin puente, aviso, enlace de vuelta condicionado y destino OAuth).
 * La lógica pura del destino se cubre en `turnosContexto.test.ts`.
 */

const login = readFileSync(
  new URL("../src/app/login/page.tsx", import.meta.url),
  "utf8",
);

test("login reconoce origen=turnos aunque no haya datos de puente", () => {
  assert.match(login, /origenDeBusqueda\(window\.location\.search\)/);
  assert.match(login, /setDesdeTurnos\(esTurnos\)/);
  assert.match(login, /prellenadoTurnos/);
});

test("el aviso de Turnos incluye vuelta solo si hay URL configurada", () => {
  assert.match(login, /MARCA\.turnosUrl/);
  assert.match(login, /urlTurnosDesdeControl\(MARCA\.turnosUrl\)/);
  assert.match(login, /Volver a GADU Turnos/);
});

test("el destino del OAuth conserva origen solo para mi-pagina", () => {
  assert.match(login, /destinoConOrigenTurnos\(/);
  assert.match(login, /const destinoSync = destinoConOrigenTurnos\(/);
  assert.match(login, /auth\/callback\?next=/);
});
