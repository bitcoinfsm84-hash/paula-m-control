import { test } from "node:test";
import assert from "node:assert/strict";

import {
  esEventoTrafico,
  etiquetaDia,
  formatearTasa,
  maximoSerie,
  parseTraficoAdmin,
  parseTraficoSuperadmin,
  resumenEmbudo,
  tasaConversion,
  type TotalesTrafico,
} from "../src/lib/trafico.ts";
import {
  DEDUPE_TTL_MS,
  claveVisita,
  claveVista,
  marcarRegistrado,
  permiteRegistrar,
  type AlmacenDedupe,
} from "../src/lib/traficoLocal.ts";

/**
 * Contrato puro de tráfico del catálogo (Fase 83).
 *
 * No toca Supabase: valida el parser de las RPC, las tasas del embudo y el
 * dedupe local de visitas/vistas.
 */

const ADMIN = {
  ok: true,
  dias: 7,
  desde: "2026-11-18",
  totales: {
    visitas: 100,
    vistas_producto: 40,
    clics_whatsapp: 10,
    clics_compartir: 2,
  },
  serie: [
    {
      dia: "2026-11-19",
      visitas: 20,
      vistas_producto: 8,
      clics_whatsapp: 2,
      clics_compartir: 0,
    },
    {
      dia: "2026-11-18",
      visitas: 30,
      vistas_producto: 12,
      clics_whatsapp: 3,
      clics_compartir: 1,
    },
  ],
  top_productos: [
    {
      producto_id: "11111111-1111-4111-8111-111111111111",
      nombre: "Cartera roja",
      categoria: "Accesorios",
      imagen_url: null,
      precio_venta: 120000,
      vistas: 25,
    },
    {
      producto_id: "22222222-2222-4222-8222-222222222222",
      nombre: "Set de minis",
      categoria: null,
      imagen_url: "/catalogo/set-1.jpg",
      precio_venta: 50000,
      vistas: 10,
    },
  ],
  ventas: 4,
};

const TOTALES: TotalesTrafico = {
  visitas: 100,
  vistasProducto: 40,
  clicsWhatsapp: 10,
  clicsCompartir: 2,
  clics: 12,
  ventas: 4,
};

test("parsea la respuesta de la dueña y ordena la serie por día", () => {
  const trafico = parseTraficoAdmin(ADMIN);
  assert.ok(trafico);
  assert.equal(trafico?.dias, 7);
  assert.equal(trafico?.desde, "2026-11-18");
  assert.equal(trafico?.totales.visitas, 100);
  assert.equal(trafico?.totales.clics, 12, "clics = whatsapp + compartir");
  assert.deepEqual(
    trafico?.serie.map((punto) => punto.dia),
    ["2026-11-18", "2026-11-19"],
    "la serie se ordena del más viejo al más nuevo",
  );
  assert.equal(trafico?.topProductos.length, 2);
  assert.equal(trafico?.topProductos[0].vistas, 25);
  assert.equal(trafico?.topProductos[1].categoria, null);
});

test("tolera array, string JSON y camelCase", () => {
  const desdeArray = parseTraficoAdmin([ADMIN]);
  assert.equal(desdeArray?.totales.visitas, 100);

  const desdeString = parseTraficoAdmin(JSON.stringify(ADMIN));
  assert.equal(desdeString?.totales.vistasProducto, 40);

  const camel = parseTraficoAdmin({
    ok: true,
    dias: 30,
    totales: {
      visitas: 5,
      vistasProducto: 3,
      clicsWhatsapp: 1,
      clicsCompartir: 0,
    },
    serie: [{ dia: "2026-11-20", visitas: 5, vistasProducto: 3 }],
    topProductos: [{ productoId: "abc", nombre: "X", vistas: 2 }],
  });
  assert.equal(camel?.totales.vistasProducto, 3);
  assert.equal(camel?.serie[0].vistasProducto, 3);
  assert.equal(camel?.topProductos[0].productoId, "abc");
});

test("descarta basura y respuestas sin ok", () => {
  assert.equal(parseTraficoAdmin(null), null);
  assert.equal(parseTraficoAdmin("no es json"), null);
  assert.equal(parseTraficoAdmin({ ok: false, motivo: "no_autorizado" }), null);
  assert.equal(parseTraficoAdmin({ ok: true }), null);
  assert.equal(
    parseTraficoSuperadmin({ ok: true, serie: [null, { visitas: 3 }], top_negocios: [{}] }),
    null,
    "sin datos mínimos no se puede armar el modelo",
  );
});

test("parsea el tráfico global del superadmin", () => {
  const trafico = parseTraficoSuperadmin({
    ok: true,
    dias: 30,
    totales: { visitas: 900, vistas_producto: 300, clics_whatsapp: 50, clics_compartir: 10 },
    serie: [{ dia: "2026-11-20", visitas: 900 }],
    top_negocios: [
      { negocio_id: "n-1", nombre: "Couture", visitas: 500, clics: 30 },
      { negocio_id: "n-2", nombre: "Otra", visitas: 400, clics: 20 },
    ],
  });
  assert.ok(trafico);
  assert.equal(trafico?.totales.clics, 60);
  assert.equal(trafico?.topNegocios.length, 2);
  assert.equal(trafico?.topNegocios[0].nombre, "Couture");
});

test("tasas del embudo y totales en cero", () => {
  assert.equal(tasaConversion(10, 40), 0.25);
  assert.equal(tasaConversion(1, 3), 0.3333);
  assert.equal(tasaConversion(5, 0), null);
  assert.equal(tasaConversion(Number.NaN, 10), null);

  const embudo = resumenEmbudo(TOTALES);
  assert.equal(embudo.vistasPorVisita, 0.4);
  assert.equal(embudo.clicsPorVista, 0.25);
  assert.equal(embudo.ventasPorClic, 0.4);

  const vacio = resumenEmbudo({
    visitas: 0,
    vistasProducto: 0,
    clicsWhatsapp: 0,
    clicsCompartir: 0,
    clics: 0,
    ventas: 0,
  });
  assert.deepEqual(vacio, {
    vistasPorVisita: 0,
    clicsPorVista: 0,
    ventasPorClic: 0,
  });
});

test("formato de tasa y de día", () => {
  assert.equal(formatearTasa(0.25), "25,0 %");
  assert.equal(formatearTasa(null), "—");
  assert.equal(etiquetaDia("2026-11-05"), "05/11");
  assert.equal(etiquetaDia("raro"), "raro");
});

test("máximo de la serie para escalar barras", () => {
  const serie = [
    { dia: "2026-11-18", visitas: 3, vistasProducto: 1, clicsWhatsapp: 0, clicsCompartir: 0 },
    { dia: "2026-11-19", visitas: 9, vistasProducto: 2, clicsWhatsapp: 1, clicsCompartir: 0 },
  ];
  assert.equal(maximoSerie(serie, "visitas"), 9);
  assert.equal(maximoSerie(serie, "vistasProducto"), 2);
  assert.equal(maximoSerie([], "visitas"), 0);
});

test("reconoce sólo eventos válidos de tráfico", () => {
  assert.equal(esEventoTrafico("visita"), true);
  assert.equal(esEventoTrafico("click_compartir"), true);
  assert.equal(esEventoTrafico("vista"), true);
  assert.equal(esEventoTrafico("click_whatsapp"), true);
  assert.equal(esEventoTrafico("compra"), false);
  assert.equal(esEventoTrafico(null), false);
});

function almacenFalso(): AlmacenDedupe & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => {
      datos.set(clave, valor);
    },
  };
}

test("el dedupe permite una visita por sesión y respeta el TTL", () => {
  const almacen = almacenFalso();
  const ahora = 1_000_000_000_000;
  const clave = claveVisita("couture");

  assert.equal(permiteRegistrar(almacen, clave, ahora), true);
  marcarRegistrado(almacen, clave, ahora);
  assert.equal(permiteRegistrar(almacen, clave, ahora + 1000), false);
  assert.equal(
    permiteRegistrar(almacen, clave, ahora + DEDUPE_TTL_MS - 1),
    false,
    "antes del TTL no vuelve a contar",
  );
  assert.equal(
    permiteRegistrar(almacen, clave, ahora + DEDUPE_TTL_MS),
    true,
    "al vencer el TTL vuelve a contar",
  );
});

test("el dedupe de vistas es por producto y no rompe sin storage", () => {
  const almacen = almacenFalso();
  marcarRegistrado(almacen, claveVista("p-1"), 1000);

  assert.equal(permiteRegistrar(almacen, claveVista("p-1"), 2000), false);
  assert.equal(permiteRegistrar(almacen, claveVista("p-2"), 2000), true);
  assert.equal(permiteRegistrar(null, claveVista("p-1"), 2000), true);

  const roto: AlmacenDedupe = {
    getItem() {
      throw new Error("bloqueado");
    },
    setItem() {
      throw new Error("bloqueado");
    },
  };
  assert.equal(permiteRegistrar(roto, "clave", 1000), true);
  assert.doesNotThrow(() => marcarRegistrado(roto, "clave", 1000));
});
