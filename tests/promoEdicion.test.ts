import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const editor = readFileSync(
  new URL(
    "../src/components/productos/promo-relampago-editor.tsx",
    import.meta.url,
  ),
  "utf8",
);
const nube = readFileSync(
  new URL("../src/lib/promoNube.ts", import.meta.url),
  "utf8",
);

test("permite editar una promo existente sin borrarla", () => {
  assert.match(editor, /const editar = \(promo: PromoAdmin\)/);
  assert.match(editor, /setEditandoId\(promo\.id\)/);
  assert.match(editor, /Guardar cambios/);
  assert.match(editor, /actualizarPromo/);
  assert.match(nube, /export async function actualizarPromo/);
  assert.match(nube, /\.update\(\{[\s\S]*?\.eq\("id", params\.promoId\)/);
});

test("busca producto por nombre, categoría o SKU", () => {
  assert.match(editor, /promo-producto-buscar/);
  assert.match(editor, /promosElegibles/);
  assert.match(editor, /producto\.codigo/);
  assert.match(editor, /No encontramos productos/);
});

test("distingue publicar ahora, encolar y guardar cambios", () => {
  assert.match(editor, /Publicar ahora/);
  assert.match(editor, /Agregar a la cola/);
  assert.match(editor, /Guardar cambios/);
  assert.match(editor, /simultanea/);
});
