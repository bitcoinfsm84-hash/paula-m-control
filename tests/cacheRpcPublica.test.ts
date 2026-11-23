import assert from "node:assert/strict";
import test from "node:test";

import {
  TTL_RPC_PUBLICA_MS,
  guardarCacheRpc,
  leerCacheRpc,
  limpiarCacheRpcPublica,
} from "../src/lib/cacheRpcPublica.ts";

test("lee el valor guardado dentro del TTL", () => {
  limpiarCacheRpcPublica();
  guardarCacheRpc("combos:demo", { combos: [] }, 1_000);
  assert.deepEqual(leerCacheRpc("combos:demo", 1_001), { combos: [] });
});

test("expira el valor pasado el TTL", () => {
  limpiarCacheRpcPublica();
  guardarCacheRpc("promos:demo", ["x"], 1_000);
  assert.equal(
    leerCacheRpc("promos:demo", 1_000 + TTL_RPC_PUBLICA_MS + 1),
    null,
  );
});

test("normaliza la clave y no mezcla slugs", () => {
  limpiarCacheRpcPublica();
  guardarCacheRpc("FAVORITOS:Demo", 1, 10);
  assert.equal(leerCacheRpc("favoritos:demo", 11), 1);
  assert.equal(leerCacheRpc("favoritos:otro", 11), null);
});

test("limpiar elimina las entradas", () => {
  limpiarCacheRpcPublica();
  guardarCacheRpc("sondeo:demo", true, 10);
  limpiarCacheRpcPublica();
  assert.equal(leerCacheRpc("sondeo:demo", 11), null);
});
