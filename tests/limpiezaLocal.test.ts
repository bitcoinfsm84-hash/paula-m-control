import { test } from "node:test";
import assert from "node:assert/strict";

import {
  contarPendientesDeCola,
  puedeBorrarLocal,
  type ItemColaLocal,
} from "../src/lib/limpiezaLocalGuard.ts";

/**
 * M2: el borrado local sólo se habilita si la cola está completamente
 * sincronizada. `failed` y `syncing` también bloquean.
 */

const item = (status: string): ItemColaLocal => ({ status });

test("cuenta como pendientes todo lo que no está sincronizado", () => {
  assert.equal(contarPendientesDeCola([]), 0);
  assert.equal(
    contarPendientesDeCola([
      item("pending"),
      item("syncing"),
      item("failed"),
      item("synced"),
    ]),
    3,
  );
  assert.equal(contarPendientesDeCola([item("synced"), item("synced")]), 0);
});

test("un estado desconocido bloquea el borrado por seguridad", () => {
  assert.equal(contarPendientesDeCola([item("otro")]), 1);
});

test("puedeBorrarLocal sólo con cero pendientes", () => {
  assert.equal(puedeBorrarLocal(0), true);
  assert.equal(puedeBorrarLocal(1), false);
  assert.equal(puedeBorrarLocal(-1), false);
  assert.equal(puedeBorrarLocal(Number.NaN), false);
});
