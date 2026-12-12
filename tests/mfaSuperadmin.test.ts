import { test } from "node:test";
import assert from "node:assert/strict";

import {
  codigoTotpValido,
  factorTotpVerificado,
  factoresTotpSinVerificar,
  mensajeErrorMfa,
  normalizarCodigoTotp,
  normalizarNivel,
  qrParaSrc,
  resolverVistaMfa,
  type EstadoMfa,
  type FactorMfa,
} from "../src/lib/mfaSuperadmin.ts";

/**
 * Paso 1 del 2FA del SuperAdmin: lógica pura del gate, sin Supabase ni red.
 */

const TOTP_VERIFICADO: FactorMfa = {
  id: "factor-totp",
  tipo: "totp",
  estado: "verified",
  nombre: "GADU Control · Superadmin",
};

const TOTP_SIN_VERIFICAR: FactorMfa = {
  id: "factor-pendiente",
  tipo: "totp",
  estado: "unverified",
  nombre: null,
};

const PHONE_VERIFICADO: FactorMfa = {
  id: "factor-phone",
  tipo: "phone",
  estado: "verified",
  nombre: null,
};

function estado(
  currentLevel: EstadoMfa["currentLevel"],
  factors: FactorMfa[],
): EstadoMfa {
  return { currentLevel, nextLevel: "aal2", factors };
}

test("aal2 entra directo al panel", () => {
  assert.equal(
    resolverVistaMfa(estado("aal2", [TOTP_VERIFICADO])),
    "verificado",
  );
});

test("aal1 con TOTP verificado pide el código", () => {
  assert.equal(
    resolverVistaMfa(estado("aal1", [TOTP_VERIFICADO])),
    "verificar",
  );
});

test("sin TOTP verificado manda a enrolar", () => {
  assert.equal(resolverVistaMfa(estado("aal1", [])), "enrolar");
  assert.equal(
    resolverVistaMfa(estado("aal1", [TOTP_SIN_VERIFICAR])),
    "enrolar",
  );
  assert.equal(
    resolverVistaMfa(estado("aal1", [PHONE_VERIFICADO])),
    "enrolar",
  );
});

test("solo un factor TOTP verificado cuenta como segundo factor", () => {
  assert.equal(factorTotpVerificado([TOTP_SIN_VERIFICAR])?.id, undefined);
  assert.equal(factorTotpVerificado([PHONE_VERIFICADO])?.id, undefined);
  assert.equal(factorTotpVerificado([TOTP_VERIFICADO])?.id, "factor-totp");
  assert.equal(
    factorTotpVerificado([PHONE_VERIFICADO, TOTP_VERIFICADO])?.id,
    "factor-totp",
  );
});

test("solo detecta TOTP sin verificar para limpiar abandonados", () => {
  assert.deepEqual(
    factoresTotpSinVerificar([
      TOTP_SIN_VERIFICAR,
      TOTP_VERIFICADO,
      PHONE_VERIFICADO,
    ]).map((factor) => factor.id),
    ["factor-pendiente"],
  );
  assert.deepEqual(factoresTotpSinVerificar([]), []);
});

test("normaliza el nivel de Supabase", () => {
  assert.equal(normalizarNivel("aal2"), "aal2");
  assert.equal(normalizarNivel("aal1"), "aal1");
  assert.equal(normalizarNivel(null), null);
  assert.equal(normalizarNivel("otro"), null);
});

test("el código TOTP se limpia y exige 6 dígitos", () => {
  assert.equal(normalizarCodigoTotp("12 34-56"), "123456");
  assert.equal(normalizarCodigoTotp("abc123"), "123");
  assert.equal(normalizarCodigoTotp(123456), "123456");
  assert.equal(codigoTotpValido("123456"), true);
  assert.equal(codigoTotpValido("12345"), false);
  assert.equal(codigoTotpValido("1234567"), false);
  assert.equal(codigoTotpValido("12a456"), false);
});

test("el QR acepta SVG crudo y data URI", () => {
  assert.equal(qrParaSrc(""), "");
  assert.equal(qrParaSrc("data:image/svg+xml;utf-8,abc"), "data:image/svg+xml;utf-8,abc");

  const raw = "<svg xmlns='http://www.w3.org/2000/svg'></svg>";
  const src = qrParaSrc(raw);
  assert.match(src, /^data:image\/svg\+xml;utf-8,/);
  assert.equal(decodeURIComponent(src.split(",")[1]), raw);
});

test("traduce errores comunes de Supabase sin mostrar crudos", () => {
  assert.match(
    mensajeErrorMfa(new Error("Invalid TOTP code")),
    /Código incorrecto/,
  );
  assert.match(
    mensajeErrorMfa(new Error("MFA challenge has expired")),
    /venció/,
  );
  assert.match(
    mensajeErrorMfa(new Error("Too many requests")),
    /Demasiados intentos/,
  );
  assert.match(
    mensajeErrorMfa(new Error("factor not found")),
    /factor ya no existe/,
  );

  const inesperado = mensajeErrorMfa(new Error("boom"));
  assert.match(inesperado, /No pudimos verificar/);
  assert.doesNotMatch(inesperado, /boom/);
});
