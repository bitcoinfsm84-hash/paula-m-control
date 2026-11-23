import assert from "node:assert/strict";
import test from "node:test";

import {
  siguienteEstadoVisual,
  type EstadoSyncVisual,
} from "../src/hooks/useSyncAutomatico.ts";

test("subiendo y ok son estados terminales visuales", () => {
  assert.equal(siguienteEstadoVisual("idle", "subiendo"), "subiendo");
  assert.equal(siguienteEstadoVisual("subiendo", "ok"), "ok");
  assert.equal(siguienteEstadoVisual("subiendo", "idle"), "idle");
});

test("el watchdog sólo demora una sincronización en curso", () => {
  assert.equal(siguienteEstadoVisual("subiendo", "timeout"), "demorado");
  assert.equal(siguienteEstadoVisual("idle", "timeout"), "idle");
  assert.equal(siguienteEstadoVisual("ok", "timeout"), "ok");
});

test("un ok posterior limpia el estado demorado", () => {
  assert.equal(siguienteEstadoVisual("demorado", "ok"), "ok");
  assert.equal(siguienteEstadoVisual("demorado", "idle"), "idle");
});

test("offline vuelve siempre a idle", () => {
  for (const estado of ["subiendo", "ok", "demorado"] as EstadoSyncVisual[]) {
    assert.equal(siguienteEstadoVisual(estado, "offline"), "idle");
  }
});
