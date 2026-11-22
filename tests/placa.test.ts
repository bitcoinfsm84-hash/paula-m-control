import { test } from "node:test";
import assert from "node:assert/strict";

import {
  FIRMA_PLACA,
  dimensionesPlaca,
  envolverTexto,
  layoutPlaca,
  nombreArchivoPlaca,
  normalizarWhatsappPlaca,
  resolverLogoPlaca,
  resumenItemsPlaca,
  textoFirmaPlaca,
  textoInsigniaPlaca,
  textoPiePlaca,
} from "../src/lib/placa.ts";

/**
 * F2 / Bloque 4 — utilidades puras de la placa (sin DOM).
 */

test("las dimensiones son 1080×1920 y 1080×1080", () => {
  assert.deepEqual(dimensionesPlaca("historia"), { ancho: 1080, alto: 1920 });
  assert.deepEqual(dimensionesPlaca("feed"), { ancho: 1080, alto: 1080 });
  // Formato desconocido cae a historia.
  assert.deepEqual(dimensionesPlaca("otro" as never), { ancho: 1080, alto: 1920 });
});

test("la placa lleva firma de autoría y la insignia sólo con ocasión", () => {
  assert.equal(FIRMA_PLACA, "creado por jacinto.cars @jacinto.cars");
  assert.equal(textoFirmaPlaca(), FIRMA_PLACA);
  assert.equal(
    textoInsigniaPlaca({
      ocasion: { etiqueta: "Navidad", motivo: "regalo" },
    }),
    "Navidad",
  );
  assert.equal(textoInsigniaPlaca({ ocasion: null }), null);
});

test("envolverTexto corta por ancho y agrega puntos suspensivos", () => {
  const medir = (texto: string) => texto.length * 10;

  assert.deepEqual(envolverTexto("Aritos de plata", 100, medir, 3), [
    "Aritos de",
    "plata",
  ]);
  // Texto vacío.
  assert.deepEqual(envolverTexto("   ", 100, medir), []);
  // Recorta a maxLineas y marca el corte.
  const lineas = envolverTexto(
    "uno dos tres cuatro cinco seis",
    40,
    medir,
    2,
  );
  assert.equal(lineas.length, 2);
  assert.match(lineas[lineas.length - 1] ?? "", /…$/);
});

test("nombreArchivoPlaca es seguro y conserva el formato", () => {
  assert.equal(
    nombreArchivoPlaca("Aritos de Plata", "historia"),
    "placa-aritos-de-plata-historia.png",
  );
  assert.equal(
    nombreArchivoPlaca("  ¡Oferta!  ", "feed"),
    "placa-oferta-feed.png",
  );
  assert.equal(nombreArchivoPlaca("", "feed"), "placa-catalogo-feed.png");
});

test("el layout de placa reserva el pie y entra en los dos formatos", () => {
  for (const formato of ["historia", "feed"] as const) {
    const layout = layoutPlaca(formato);
    assert.equal(layout.cabe, true, `${formato}: el contenido entra`);
    assert.ok(
      layout.yMaxContenido <= layout.yPie - 16,
      `${formato}: no pisa el pie`,
    );
    assert.ok(layout.yPie < layout.alto, `${formato}: pie dentro del lienzo`);
    assert.ok(
      layout.yFoto + layout.altoFoto < layout.yTexto,
      `${formato}: la foto termina antes del texto`,
    );
  }
});

test("la foto es 1:1 en ambos formatos", () => {
  for (const formato of ["historia", "feed"] as const) {
    const layout = layoutPlaca(formato);
    assert.equal(
      layout.altoFoto,
      layout.anchoFoto,
      `${formato}: la foto es cuadrada`,
    );
    assert.ok(
      layout.xFoto >= layout.margen,
      `${formato}: la foto respeta el margen`,
    );
    assert.ok(
      layout.xFoto + layout.anchoFoto <= layout.ancho - layout.margen,
      `${formato}: la foto no se sale del lienzo`,
    );
    assert.ok(
      layout.yFoto + layout.altoFoto < layout.yTexto,
      `${formato}: la foto termina antes del texto`,
    );
  }

  assert.equal(layoutPlaca("historia").anchoFoto, 920);
  assert.equal(layoutPlaca("feed").anchoFoto, 520);
});

test("Feed amplía la foto 1:1 sin pisar el encabezado ni el pie", () => {
  const feed = layoutPlaca("feed");
  assert.equal(feed.anchoFoto, 520);
  assert.equal(feed.altoFoto, 520);
  assert.ok(feed.anchoFoto > 460, "la foto de Feed es más grande");
  assert.ok(feed.yMarca < feed.ySubtitulo, "marca antes del subtítulo");
  assert.ok(feed.ySubtitulo < feed.yFoto, "el encabezado termina antes de la foto");
  assert.equal(feed.cabe, true);
});

test("Feed achica la foto respecto de Historias y limita el detalle", () => {
  const feed = layoutPlaca("feed");
  const historia = layoutPlaca("historia");
  assert.equal(feed.altoFoto, 520);
  assert.equal(feed.maxLineasDetalle, 1);
  assert.equal(historia.maxLineasDetalle, 2);
  assert.ok(historia.altoFoto > feed.altoFoto);
});

test("el logo circular usa la URL o cae a las iniciales", () => {
  assert.deepEqual(
    resolverLogoPlaca("Paula M Control", "https://x/logo.png"),
    { url: "https://x/logo.png", iniciales: "PM" },
  );
  assert.deepEqual(resolverLogoPlaca("Paula M Control", null), {
    url: null,
    iniciales: "PM",
  });
  assert.deepEqual(resolverLogoPlaca("Paula M Control", "  "), {
    url: null,
    iniciales: "PM",
  });
  assert.deepEqual(resolverLogoPlaca("", "javascript:alert(1)"), {
    url: null,
    iniciales: "PM",
  });
});

test("el pie usa el WhatsApp de la vendedora o del negocio", () => {
  assert.equal(
    normalizarWhatsappPlaca("+54 9 11 5555-5555"),
    "+5491155555555",
  );
  assert.equal(normalizarWhatsappPlaca(""), null);
  assert.equal(normalizarWhatsappPlaca("123"), null);

  assert.deepEqual(
    textoPiePlaca({
      whatsapp: "+54 9 11 5555-5555",
      vendedor: "Ana",
      cta: "Consultá por WhatsApp",
    }),
    {
      principal: "WhatsApp: +5491155555555",
      secundaria: "Recomendado por Ana",
    },
  );

  // Sin número: fallback limpio, sin vendedora.
  assert.deepEqual(
    textoPiePlaca({ whatsapp: null, vendedor: null, cta: null }),
    { principal: "Consultá por WhatsApp", secundaria: null },
  );

  // CTA propio cuando no hay número.
  assert.equal(
    textoPiePlaca({ whatsapp: null, vendedor: null, cta: "Escribinos" }).principal,
    "Escribinos",
  );
});

test("resumenItemsPlaca lista los productos del combo sin saturar", () => {
  assert.equal(
    resumenItemsPlaca(["2× Aritos", "1× Buzo"]),
    "2× Aritos · 1× Buzo",
  );
  assert.equal(resumenItemsPlaca([], 4), "");
  assert.equal(
    resumenItemsPlaca(["a", "b", "c", "d"], 2),
    "a · b · +2 más",
  );
});
