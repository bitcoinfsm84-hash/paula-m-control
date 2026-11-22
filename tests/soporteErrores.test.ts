import { test } from "node:test";
import assert from "node:assert/strict";

import { mensajeErrorInvocacionSoporte } from "../src/lib/soporteErrores.ts";

test("404 de la Edge Function se explica como función no desplegada", () => {
  const mensaje = mensajeErrorInvocacionSoporte(
    "Failed to send a request to the Edge Function",
    404,
  );
  assert.match(mensaje, /función de soporte/);
  assert.match(mensaje, /desplegada/);
  assert.doesNotMatch(mensaje, /Failed to send/);
});

test("errores de red también se traducen", () => {
  assert.match(
    mensajeErrorInvocacionSoporte("Failed to fetch", undefined),
    /No pudimos contactar/,
  );
});

test("el detalle del cuerpo gana y los errores de negocio se conservan", () => {
  assert.equal(
    mensajeErrorInvocacionSoporte("cualquier cosa", 403, "Código incorrecto"),
    "Código incorrecto",
  );
  assert.equal(
    mensajeErrorInvocacionSoporte("La solicitud ya fue usada", 409),
    "La solicitud ya fue usada",
  );
});
