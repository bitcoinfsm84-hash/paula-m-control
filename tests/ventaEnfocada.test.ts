import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const venta = readFileSync(
  new URL("../src/app/ventas/nueva/page.tsx", import.meta.url),
  "utf8",
);
const editor = readFileSync(
  new URL(
    "../src/components/productos/promo-relampago-editor.tsx",
    import.meta.url,
  ),
  "utf8",
);
const sql = readFileSync(
  new URL(
    "../supabase/migrations/20270117000000_promo_cuotas.sql",
    import.meta.url,
  ),
  "utf8",
);

test("la venta enfocada oculta el catálogo hasta pedir otro producto", () => {
  assert.match(venta, /ventaEnfocada/);
  assert.match(venta, /buscadorProductosAbierto/);
  assert.match(venta, /Agregar otro producto/);
  assert.match(venta, /El catálogo completo queda oculto/);
});

test("el cierre bloqueado explica qué falta", () => {
  assert.match(venta, /motivoNoConfirmar/);
  assert.match(venta, /Elegí un cliente en el Paso 1/);
  assert.match(venta, /Agregá al menos un producto/);
  assert.match(venta, /Para confirmar, falta:/);
  assert.match(venta, /Completá el plan de cuotas/);
});

test("la oferta permite configurar cuotas y monto por cuota", () => {
  assert.match(editor, /Cuotas de la oferta/);
  assert.match(editor, /Monto por cuota/);
  assert.match(editor, /cuotasCantidad/);
  assert.match(editor, /montoCuota/);
  assert.match(sql, /cuotas_cantidad/);
  assert.match(sql, /monto_cuota/);
  assert.match(sql, /create or replace function public\.catalogo_promos_activas/);
});

test("la venta precarga el plan de la oferta y permite quitarlo", () => {
  assert.match(venta, /promoDelPlan/);
  assert.match(venta, /Plan de la oferta/);
  assert.match(venta, /Usar plan normal/);
  assert.match(venta, /quitarPlanPromo/);
});
