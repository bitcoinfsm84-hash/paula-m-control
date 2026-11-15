import { test } from "node:test";
import assert from "node:assert/strict";

import {
  categoriaVisible,
  descripcionCatalogo,
  esImagenExternaOptimizable,
  imagenCompartible,
  imagenParaCompartir,
  textoProductos,
  urlImagenVisible,
  urlProxyImagen,
} from "../src/components/catalogo/helpers.ts";

/**
 * Tests puros de la capa de presentación del catálogo.
 *
 * No duplican los tests de `src/lib/catalogo.ts`: acá se cubren las decisiones
 * de imágenes y textos que usa la página pública (qué se puede mostrar, qué se
 * puede compartir y cómo se nombra el estado vacío).
 */

test("urlImagenVisible acepta http(s), data:image y rutas internas", () => {
  assert.equal(
    urlImagenVisible("https://cdn.example.com/blusa.jpg"),
    "https://cdn.example.com/blusa.jpg",
  );
  assert.equal(
    urlImagenVisible("http://localhost:54321/storage/v1/object/public/x.jpg"),
    "http://localhost:54321/storage/v1/object/public/x.jpg",
  );
  assert.equal(
    urlImagenVisible("data:image/jpeg;base64,AAAA"),
    "data:image/jpeg;base64,AAAA",
  );
  assert.equal(urlImagenVisible("/imagenes/blusa.jpg"), "/imagenes/blusa.jpg");
  assert.equal(urlImagenVisible("  https://x.test/a.jpg  "), "https://x.test/a.jpg");
});

test("urlImagenVisible rechaza esquemas y valores peligrosos", () => {
  for (const valor of [
    "",
    "   ",
    null,
    undefined,
    "javascript:alert(1)",
    "data:text/html;base64,AAAA",
    "//evil.example/x.jpg",
    "ftp://x.test/a.jpg",
    "imagenes/blusa.jpg",
  ]) {
    assert.equal(
      urlImagenVisible(valor),
      null,
      `esperaba null para ${String(valor)}`,
    );
  }
});

test("imagenCompartible exige URL absoluta http(s)", () => {
  assert.equal(
    imagenCompartible("https://cdn.example.com/a.jpg"),
    "https://cdn.example.com/a.jpg",
  );
  // Las data URL y las rutas internas se ven bien en la página, pero no sirven
  // como og:image (las redes necesitan una URL absoluta).
  assert.equal(imagenCompartible("data:image/jpeg;base64,AAAA"), null);
  assert.equal(imagenCompartible("/imagenes/a.jpg"), null);
  assert.equal(imagenCompartible(null), null);
});

test("imagenParaCompartir se queda con la primera candidata válida", () => {
  assert.equal(
    imagenParaCompartir([
      null,
      "data:image/png;base64,AAAA",
      "/imagenes/local.jpg",
      "https://cdn.example.com/producto.jpg",
      "https://cdn.example.com/otra.jpg",
    ]),
    "https://cdn.example.com/producto.jpg",
  );

  assert.equal(imagenParaCompartir([]), null);
  assert.equal(imagenParaCompartir([null, undefined, ""]), null);
});

test("textoProductos cuenta en singular, plural y vacío", () => {
  assert.equal(textoProductos(0), "Todavía no hay productos");
  assert.equal(textoProductos(1), "1 producto");
  assert.equal(textoProductos(2), "2 productos");
  assert.equal(textoProductos(24), "24 productos");

  // Datos rotos no deben mostrar "NaN productos".
  assert.equal(textoProductos(-3), "Todavía no hay productos");
  assert.equal(textoProductos(Number.NaN), "Todavía no hay productos");
});

test("descripcionCatalogo nombra al negocio y la cantidad", () => {
  assert.equal(
    descripcionCatalogo("Couture Boutique", 1),
    "Catálogo de Couture Boutique: 1 producto. Consultanos por WhatsApp.",
  );
  assert.equal(
    descripcionCatalogo("Couture Boutique", 8),
    "Catálogo de Couture Boutique: 8 productos. Consultanos por WhatsApp.",
  );
  assert.equal(
    descripcionCatalogo("Couture Boutique", 0),
    "El catálogo de Couture Boutique todavía no tiene productos publicados.",
  );

  // Nombre ausente o en blanco: la descripción no queda huérfana.
  assert.ok(descripcionCatalogo("   ", 3).includes("este negocio"));
  assert.ok(descripcionCatalogo(null, 3).includes("este negocio"));

  // Sin teléfono no se promete un canal que la página no muestra.
  assert.equal(
    descripcionCatalogo("Couture Boutique", 2, false),
    "Catálogo de Couture Boutique: 2 productos. Consultanos por disponibilidad y precios.",
  );
});

test("categoriaVisible usa la categoría cargada o cae a Catálogo", () => {
  assert.equal(categoriaVisible({ categoria: "Ropa" }), "Ropa");
  assert.equal(categoriaVisible({ categoria: "  Calzado  " }), "Calzado");
  assert.equal(categoriaVisible({ categoria: null }), "Catálogo");
  assert.equal(categoriaVisible({ categoria: "   " }), "Catálogo");
});

test("sólo Unsplash y LoremFlickr usan el optimizador next/image", () => {
  for (const url of [
    "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=800&h=1000",
    "https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=800&q=80",
    "https://loremflickr.com/800/1000/dress?lock=12345",
  ]) {
    assert.equal(esImagenExternaOptimizable(url), true, url);
  }

  for (const url of [
    "https://picsum.photos/seed/couture-01/800/1000",
    "https://fastly.picsum.photos/id/10/800/1000.jpg",
    "https://proyecto.supabase.co/storage/v1/object/public/productos/x.jpg",
    "https://otro-cdn.test/foto.jpg",
    "data:image/jpeg;base64,AAAA",
    "/imagenes/local.jpg",
    "",
    null,
  ]) {
    assert.equal(esImagenExternaOptimizable(url), false, String(url));
    assert.equal(urlProxyImagen(url), null, String(url));
  }
});

test("el proxy de imágenes acepta Unsplash y LoremFlickr", () => {
  const original =
    "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=800&q=80";
  const proxy = urlProxyImagen(original);
  assert.equal(
    proxy,
    `/api/imagen-remota?url=${encodeURIComponent(original)}`,
  );
  assert.ok(proxy?.startsWith("/api/imagen-remota?url="));

  const flickr = "https://loremflickr.com/800/1000/dress?lock=12345";
  assert.equal(
    urlProxyImagen(flickr),
    `/api/imagen-remota?url=${encodeURIComponent(flickr)}`,
  );
  assert.equal(urlProxyImagen("https://picsum.photos/seed/x/800/1000"), null);
  assert.equal(urlProxyImagen("javascript:alert(1)"), null);
  assert.equal(urlProxyImagen("https://evil.test/x.jpg"), null);
});
