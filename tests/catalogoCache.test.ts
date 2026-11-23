import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  CLAVE_CATALOGO_CACHE,
  TTL_CATALOGO_MS,
  borrarCatalogoCache,
  guardarCatalogoCache,
  leerCatalogoCache,
  limpiarMemoriaCatalogoCache,
  type AlmacenCatalogoCache,
} from "../src/lib/catalogoCache.ts";
import type { CatalogoPublico } from "../src/lib/catalogo.ts";

const fuente = readFileSync(
  new URL("../src/lib/catalogoNube.ts", import.meta.url),
  "utf8",
);
const vidriera = readFileSync(
  new URL("../src/components/catalogo/vidriera-catalogo.tsx", import.meta.url),
  "utf8",
);

function almacenFalso(): AlmacenCatalogoCache & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => datos.set(clave, valor),
    removeItem: (clave) => datos.delete(clave),
  };
}

function catalogo(slug = "boutique"): CatalogoPublico {
  return {
    negocio: {
      id: "n1",
      nombre_negocio: "Boutique",
      slug,
      telefono: null,
      logo_url: null,
      tema_catalogo: "auto",
      modo_catalogo: "dia",
      instagram_url: null,
      envios_texto: null,
    },
    productos: [],
  };
}

test("lee y guarda el catálogo durante la ventana TTL", () => {
  limpiarMemoriaCatalogoCache();
  const almacen = almacenFalso();
  const ahora = 1_000_000;
  guardarCatalogoCache("boutique", catalogo(), ahora, almacen);
  assert.equal(leerCatalogoCache("boutique", ahora + 1000, almacen)?.negocio.slug, "boutique");
});

test("la caché vence y no devuelve datos viejos indefinidamente", () => {
  limpiarMemoriaCatalogoCache();
  const almacen = almacenFalso();
  const ahora = 1_000_000;
  guardarCatalogoCache("boutique", catalogo(), ahora, almacen);
  assert.equal(
    leerCatalogoCache("boutique", ahora + TTL_CATALOGO_MS + 1, almacen),
    null,
  );
});

test("borrar elimina la entrada del dispositivo y de memoria", () => {
  limpiarMemoriaCatalogoCache();
  const almacen = almacenFalso();
  guardarCatalogoCache("boutique", catalogo(), Date.now(), almacen);
  assert.ok(almacen.datos.has(CLAVE_CATALOGO_CACHE));
  borrarCatalogoCache("boutique", almacen);
  assert.equal(leerCatalogoCache("boutique", Date.now(), almacen), null);
});

test("el catálogo público usa la caché y permite forzar refresco", () => {
  assert.match(fuente, /leerCatalogoCache\(normalizado\)/);
  assert.match(fuente, /guardarCatalogoCache\(normalizado/);
  assert.match(fuente, /opciones\.forzar/);
  assert.match(vidriera, /guardarCatalogoCache\(negocio\.slug/);
});
