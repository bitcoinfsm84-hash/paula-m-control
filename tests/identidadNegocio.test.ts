import { test } from "node:test";
import assert from "node:assert/strict";

import {
  aplicarIdentidadComprobante,
  identidadDeAcceso,
  inicialesNegocio,
  urlLogoUtilizable,
} from "../src/lib/identidadNegocio.ts";

/**
 * Identidad del negocio (Fase 5): módulo puro.
 *
 * El comprobante y la cabecera deben firmar con el negocio, nunca con la
 * empleada o revendedora que hizo la operación.
 */

const EMPLEADA = {
  nombreNegocio: "Paula M Control",
  telefono: "11 5555-9999",
  logoUrl: "data:image/png;base64,LOGO",
};

test("identidadDeAcceso normaliza vacíos y ausencias", () => {
  assert.deepEqual(identidadDeAcceso(EMPLEADA), {
    nombre: "Paula M Control",
    telefono: "11 5555-9999",
    logoUrl: "data:image/png;base64,LOGO",
  });
  assert.deepEqual(identidadDeAcceso(null), {
    nombre: null,
    telefono: null,
    logoUrl: null,
  });
  assert.deepEqual(identidadDeAcceso({ nombreNegocio: "  ", telefono: "" }), {
    nombre: null,
    telefono: null,
    logoUrl: null,
  });
});

test("el negocio pisa los datos personales del comprobante", () => {
  const datos = {
    nombreNegocio: "Foto de la empleada",
    negocioTelefono: "000",
    negocioFoto: "data:image/png;base64,FOTO-EMPLEADA",
    clienteNombre: "María",
  };
  const salida = aplicarIdentidadComprobante(datos, identidadDeAcceso(EMPLEADA));

  assert.equal(salida.nombreNegocio, "Paula M Control");
  assert.equal(salida.negocioTelefono, "11 5555-9999");
  assert.equal(salida.negocioFoto, "data:image/png;base64,LOGO");
  assert.equal(salida.clienteNombre, "María"); // el cliente no se toca
});

test("sin logo propio no se filtra la foto de la empleada", () => {
  const salida = aplicarIdentidadComprobante(
    {
      nombreNegocio: "X",
      negocioFoto: "data:image/png;base64,FOTO-EMPLEADA",
    },
    identidadDeAcceso({ nombreNegocio: "Paula M Control" }),
  );

  assert.equal(salida.nombreNegocio, "Paula M Control");
  assert.equal(salida.negocioFoto, null);
});

test("sin identidad se respeta lo que venga (modo sin SQL / tests)", () => {
  const datos = { nombreNegocio: "Boutique Norte", negocioFoto: "x" };
  assert.deepEqual(aplicarIdentidadComprobante(datos, null), datos);
});

test("iniciales del negocio para el monograma", () => {
  assert.equal(inicialesNegocio("Paula M Control"), "PM");
  assert.equal(inicialesNegocio("  boutique   norte "), "BN");
  assert.equal(inicialesNegocio("Paula"), "P");
  assert.equal(inicialesNegocio(""), "PM");
  assert.equal(inicialesNegocio(null), "PM");
});

test("urlLogoUtilizable acepta data URL, http(s) y ruta local", () => {
  assert.equal(urlLogoUtilizable("data:image/png;base64,AAA"), "data:image/png;base64,AAA");
  assert.equal(urlLogoUtilizable("https://cdn.test/logo.png"), "https://cdn.test/logo.png");
  assert.equal(urlLogoUtilizable("/logos/paula.png"), "/logos/paula.png");
  assert.equal(urlLogoUtilizable("javascript:alert(1)"), null);
  assert.equal(urlLogoUtilizable("  "), null);
  assert.equal(urlLogoUtilizable(null), null);
});
