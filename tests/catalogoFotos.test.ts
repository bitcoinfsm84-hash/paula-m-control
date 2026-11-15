import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * El catálogo de prueba debe funcionar sin red: 25 fotos locales, 5 por
 * categoría, con tamaño suficiente para verse bien en las tarjetas 4:5.
 */

const DIRECTORIO = fileURLToPath(new URL("../public/catalogo/", import.meta.url));

test("existen las 25 fotos locales del catálogo", () => {
  const archivos = readdirSync(DIRECTORIO).filter((archivo) =>
    archivo.endsWith(".jpg"),
  );

  assert.equal(archivos.length, 25);

  for (const grupo of ["ropa", "cartera", "zapatilla", "perfume", "hogar"]) {
    const delGrupo = archivos.filter((archivo) => archivo.startsWith(`${grupo}-`));
    assert.equal(delGrupo.length, 5, `faltan fotos de ${grupo}`);
  }

  for (const archivo of archivos) {
    const bytes = statSync(join(DIRECTORIO, archivo)).size;
    assert.ok(bytes > 15_000, `${archivo} parece vacío o corrupto (${bytes} bytes)`);
  }
});
