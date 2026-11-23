import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  fechaFinDesdeInicio,
  inicioColaSiguiente,
} from "../src/lib/promoRelampago.ts";

const editor = readFileSync(
  new URL(
    "../src/components/productos/promo-relampago-editor.tsx",
    import.meta.url,
  ),
  "utf8",
);
const sql = readFileSync(
  new URL(
    "../supabase/migrations/20270115000000_promo_cola.sql",
    import.meta.url,
  ),
  "utf8",
);
const vidriera = readFileSync(
  new URL("../src/components/catalogo/vidriera-catalogo.tsx", import.meta.url),
  "utf8",
);

test("la cola empieza después de la última promo activa", () => {
  const ahora = Date.UTC(2026, 10, 22, 12, 0, 0);
  const inicio = inicioColaSiguiente(
    [
      { activa: true, terminaEn: new Date(ahora + 2 * 86400000).toISOString() },
      { activa: true, terminaEn: new Date(ahora + 5 * 86400000).toISOString() },
      { activa: false, terminaEn: new Date(ahora + 9 * 86400000).toISOString() },
    ],
    ahora,
  );
  assert.equal(inicio, new Date(ahora + 5 * 86400000).toISOString());
  assert.equal(
    fechaFinDesdeInicio(inicio, 2),
    new Date(ahora + 7 * 86400000).toISOString(),
  );
});

test("el SQL convierte la tabla en cola con id, inicio y orden", () => {
  assert.match(sql, /add column if not exists id/);
  assert.match(sql, /add column if not exists inicia_en/);
  assert.match(sql, /promociones_relampago_cola_unica/);
  assert.match(sql, /order by pr\.orden/);
  assert.doesNotMatch(sql, /pr\.inicia_en <= now\(\)/);
});

test("el editor administra varias promos y la vidriera busca la siguiente", () => {
  assert.match(editor, /consultarPromosAdmin/);
  assert.match(editor, /Agregar a la cola/);
  assert.match(editor, /guardarPromo/);
  assert.match(vidriera, /consultarPromosActivas/);
  assert.match(vidriera, /manejarCierrePromo/);
});
