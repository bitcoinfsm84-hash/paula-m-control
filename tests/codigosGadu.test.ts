import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("SQL de códigos GADU y migración quedan espejados", () => {
  const sql = leer("supabase/sql/fase102-codigos-gadu.sql");
  const migracion = leer(
    "supabase/migrations/20270141090000_codigos_gadu.sql",
  );

  assert.equal(sql, migracion);
  assert.match(sql, /GADU-/);
  assert.match(sql, /ABCDEFGHJKLMNPQRSTUVWXYZ23456789/);
  assert.match(sql, /negocio_id/);
  assert.match(sql, /fecha_ancla/);
  assert.match(sql, /visible_hasta/);
  assert.match(sql, /corte_real/);
  assert.match(sql, /admin_generar_codigo_gadu/);
  assert.match(sql, /admin_rehabilitar_gadu/);
  assert.match(sql, /es_lifetime/);
  assert.match(sql, /negocios[\s\S]*plan_codigo/);
  assert.match(sql, /notify pgrst, 'reload schema';/);
});

test("el ciclo visible no acumula la gracia de períodos anteriores", () => {
  const sql = leer("supabase/sql/fase102-codigos-gadu.sql");

  assert.match(sql, /v_inicio := coalesce\(/);
  assert.match(sql, /v_visible := v_inicio \+ interval '30 days'/);
  assert.match(sql, /v_corte\s+:= v_inicio \+ interval '40 days'/);
  assert.doesNotMatch(sql, /v_inicio := v_cupon\.inicio_ciclo \+ interval '30 days'/);
});

test("el superadmin tiene tarjeta para generar/rehabilitar y copiar", () => {
  const card = leer("src/components/superadmin/codigo-gadu-card.tsx");
  const detalle = leer(
    "src/app/superadmin/negocios/[id]/detalle-negocio.tsx",
  );
  const nube = leer("src/lib/cuponesNube.ts");

  assert.match(card, /generarCodigoGadu/);
  assert.match(card, /rehabilitarCodigoGadu/);
  assert.match(card, /Copiar mensaje para WhatsApp/);
  assert.match(card, /suscripcion\?codigo=/);
  assert.match(detalle, /CodigoGaduCard/);
  assert.match(nube, /generarCodigoGadu/);
  assert.match(nube, /rehabilitarCodigoGadu/);
});

test("el comercio puede canjear desde ?codigo= y ver la fecha visible", () => {
  const pagina = leer("src/app/suscripcion/page.tsx");
  const nube = leer("src/lib/suscripcionNube.ts");

  assert.match(pagina, /useSearchParams/);
  assert.match(pagina, /searchParams\.get\("codigo"\)/);
  assert.match(pagina, /GADU-XXXXXXX/);
  assert.match(pagina, /fechaVisibleHasta/);
  assert.match(nube, /fechaVisiblesRestantes|diasVisiblesRestantes/);
  assert.match(nube, /enGracia/);
});
