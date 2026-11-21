import { test } from "node:test";
import assert from "node:assert/strict";

import {
  digitosTelefono,
  faltaPerfil,
  nombreCompleto,
  palabrasNombre,
  perfilCompleto,
  telefonoValido,
} from "../src/lib/perfil.ts";

/**
 * Fase 57 / P5b — perfil completo (nombre + teléfono personal).
 */

test("nombreCompleto exige 2+ palabras", () => {
  assert.equal(nombreCompleto("Paula"), false);
  assert.equal(nombreCompleto("Paula Méndez"), true);
  assert.equal(nombreCompleto("  Paula   Méndez  "), true);
  assert.equal(nombreCompleto(""), false);
  assert.equal(nombreCompleto(null), false);
  assert.deepEqual(palabrasNombre("Paula Méndez"), ["Paula", "Méndez"]);
});

test("telefonoValido acepta 8..15 dígitos con separadores", () => {
  assert.equal(telefonoValido("11 5555-4444"), true); // 10 dígitos
  assert.equal(telefonoValido("+54 9 351 555-4444"), true); // 12 dígitos
  assert.equal(telefonoValido("1234567"), false); // 7
  assert.equal(telefonoValido("1234567890123456"), false); // 16
  assert.equal(telefonoValido(""), false);
  assert.equal(digitosTelefono("+54 9 351 555-4444"), 13);
});

test("perfilCompleto combina nombre y teléfono", () => {
  assert.equal(
    perfilCompleto({ nombre: "Paula Méndez", telefono: "351 555-4444" }),
    true,
  );
  assert.equal(perfilCompleto({ nombre: "Paula", telefono: "351 555-4444" }), false);
  assert.equal(
    perfilCompleto({ nombre: "Paula Méndez", telefono: "123" }),
    false,
  );
  assert.equal(perfilCompleto({}), false);
});

test("faltaPerfil distingue qué falta", () => {
  assert.equal(faltaPerfil({ nombre: "Paula", telefono: "" }), "ambos");
  assert.equal(faltaPerfil({ nombre: "Paula", telefono: "3515554444" }), "nombre");
  assert.equal(
    faltaPerfil({ nombre: "Paula Méndez", telefono: "" }),
    "telefono",
  );
  assert.equal(
    faltaPerfil({ nombre: "Paula Méndez", telefono: "3515554444" }),
    null,
  );
});
