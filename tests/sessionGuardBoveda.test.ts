import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("SessionGuard limpia la Bóveda cuando no hay sesión verificable", () => {
  const guard = leer("src/components/auth/SessionGuard.tsx");

  assert.match(guard, /import \{ limpiarSesionBoveda \}/);
  assert.match(guard, /if \(!uid\) \{[\s\S]{0,220}limpiarSesionBoveda\(\)/);
  assert.match(guard, /limpiarSesionBoveda\(\);[\s\S]{0,120}clearActiveUser\(\)/);
});
