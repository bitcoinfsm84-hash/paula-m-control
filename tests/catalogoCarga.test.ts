import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) => readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("el catálogo público tiene su propio esqueleto de carga, no el splash de GADU", () => {
  const catalogoLoading = leer("src/app/catalogo/[slug]/loading.tsx");
  const productoLoading = leer(
    "src/app/catalogo/[slug]/[producto_slug]/loading.tsx",
  );
  const esqueleto = leer("src/components/catalogo/catalogo-cargando.tsx");

  assert.match(catalogoLoading, /CatalogoCargando/);
  assert.match(productoLoading, /CatalogoCargando/);
  assert.match(esqueleto, /aria-label=\{producto \? "Cargando producto" : "Cargando catálogo"\}/);
  assert.doesNotMatch(esqueleto, /MarcaApertura|MARCA\.nombre/);
});

test("Productos no muestra un contador 0 mientras carga el catálogo", () => {
  const productos = leer("src/app/productos/page.tsx");
  assert.match(productos, /\{!isLoading \? \(/);
  assert.match(productos, /Revisar catálogo \(\{problemasCatalogo\}\)/);
});

test("las cuotas de la tarjeta usan la moneda del negocio y no se cortan", () => {
  const tarjeta = leer("src/components/catalogo/tarjeta-producto.tsx");
  assert.match(tarjeta, /resumenCuotasCoherente\(producto, negocio\.moneda\)/);
  assert.match(tarjeta, /whitespace-nowrap tabular-nums/);
});
