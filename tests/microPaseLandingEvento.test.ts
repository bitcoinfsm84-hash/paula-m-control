import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("la variante compacto usa la misma caja que el catálogo", () => {
  const view = leer("src/components/landing/landing-publica-view.tsx");
  const compacto = view.slice(
    view.indexOf('if (variante === "compacto")'),
    view.indexOf('const editorial = variante === "editorial"'),
  );

  assert.match(
    compacto,
    /rounded-lg border border-line bg-surface p-3 shadow-sm/,
  );
  assert.match(compacto, /object-cover object-top/);
});

test("el aviso de copiado del evento se limpia sin timer huérfano", () => {
  const modal = leer("src/components/catalogo/EventoCompletoModal.tsx");

  assert.doesNotMatch(
    modal,
    /window\.setTimeout\(\(\) => setCopiado\(null\), 2000\)/,
  );
  assert.match(modal, /return \(\) => window\.clearTimeout\(timer\)/);
});
