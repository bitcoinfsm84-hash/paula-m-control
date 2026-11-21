import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ENVIOS_TEXTO_DEFAULT,
  textoEnvios,
  textoRecomendado,
} from "../src/lib/catalogo.ts";

/**
 * Fase 52 — F1: texto de envíos editable y atribución visible sin UUID crudo.
 */

/* -------------------------------------------------------------------------- */
/* textoEnvios                                                                */
/* -------------------------------------------------------------------------- */

test("sin texto cargado se usa el default", () => {
  assert.equal(textoEnvios(null), ENVIOS_TEXTO_DEFAULT);
  assert.equal(textoEnvios({}), ENVIOS_TEXTO_DEFAULT);
  assert.equal(textoEnvios({ envios_texto: null }), ENVIOS_TEXTO_DEFAULT);
  assert.equal(textoEnvios({ envios_texto: "   " }), ENVIOS_TEXTO_DEFAULT);
  assert.equal(ENVIOS_TEXTO_DEFAULT, "Envíos a domicilio en zona de Alta Gracia");
});

test("el texto del negocio se sanea y se recorta a 120", () => {
  assert.equal(
    textoEnvios({ envios_texto: "  Envíos   a todo el país  " }),
    "Envíos a todo el país",
  );
  // Sin caracteres de control ni HTML (se muestran como texto, nunca markup).
  const sanado = textoEnvios({ envios_texto: "Envíos <b>gratis</b>\u0000 hoy" });
  assert.doesNotMatch(sanado, /[<>]/);
  assert.doesNotMatch(sanado, /[\u0000-\u001f]/);
  assert.match(sanado, /gratis/);
  // Tope de longitud.
  const largo = textoEnvios({ envios_texto: "x".repeat(200) });
  assert.equal(largo.length, 120);
});

/* -------------------------------------------------------------------------- */
/* textoRecomendado                                                           */
/* -------------------------------------------------------------------------- */

const UUID = "11111111-1111-1111-1111-111111111111";

test("con nombre resuelto se muestra el nombre", () => {
  assert.equal(textoRecomendado(UUID, "Lucía"), "Lucía");
  assert.equal(textoRecomendado(UUID, "  Lucía  "), "Lucía");
  // El nombre resuelto manda aunque el ref sea texto libre.
  assert.equal(textoRecomendado("Recomendada", "Lucía"), "Lucía");
});

test("un UUID sin nombre resuelto no se muestra nunca", () => {
  assert.equal(textoRecomendado(UUID, null), null);
  assert.equal(textoRecomendado(UUID, "   "), null);
  assert.equal(textoRecomendado(UUID), null);
});

test("un ref de texto libre se muestra saneado", () => {
  assert.equal(textoRecomendado("  Lucía   Pérez ", null), "Lucía Pérez");
  assert.equal(textoRecomendado("", null), null);
  assert.equal(textoRecomendado(null, null), null);
  // Control/HTML fuera.
  assert.equal(textoRecomendado("A\u0000B<C>", null), "A B C");
});
