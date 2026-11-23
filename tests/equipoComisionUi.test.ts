import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const equipo = readFileSync(
  new URL("../src/app/admin/equipo/page.tsx", import.meta.url),
  "utf8",
);

test("la fila de revendedora muestra la comisión y abre el editor", () => {
  assert.match(equipo, /miembro\.rol === "revendedor"/);
  assert.match(equipo, /Comisión\{" "\}/);
  assert.match(equipo, /comisiones\.get\(miembro\.usuarioId\)/);
  assert.match(equipo, /abrirComision\(miembro\)/);
  assert.match(equipo, /Editar comisión/);
});

test("el editor guarda mediante la RPC de comisión", () => {
  assert.match(equipo, /actualizarComision\(/);
  assert.match(equipo, /listarComisionesEquipo\(\)/);
  assert.match(equipo, /setComisiones/);
});
