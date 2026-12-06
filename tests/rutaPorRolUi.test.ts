import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

/**
 * Contratos de UI que protegen el guard de roles.
 *
 * El repo no tiene un runner DOM (jsdom/testing-library): estos tests leen el
 * componente y verifican el orden del guard y que `SinPermiso` no monte datos.
 * La lógica pura de decisión se cubre además en `navAcceso.test.ts`.
 */

test("RutaPorRol evalúa el permiso antes de montar children", () => {
  const fuente = leer("src/components/auth/RutaPorRol.tsx");

  assert.match(fuente, /rutaBloqueadaParaRol/);
  assert.match(fuente, /<SinPermiso/);
  assert.match(fuente, /if \(rutaBloqueadaParaRol\(rol, pathname\)\)/);

  const guard = fuente.indexOf("rutaBloqueadaParaRol(rol, pathname)");
  const children = fuente.lastIndexOf("return <>{children}</>");
  assert.ok(guard >= 0, "falta el guard por ruta");
  assert.ok(children > guard, "children se monta antes del guard");
});

test("SinPermiso no consulta datos de negocio", () => {
  const fuente = leer("src/components/auth/SinPermiso.tsx");

  assert.match(fuente, /cerrarSesionCompleta/);
  assert.match(fuente, /rutaInicioPara/);
  assert.doesNotMatch(fuente, /useProductos|useSuscripcion|db\./);
});
