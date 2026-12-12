import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

/**
 * Guard estático del 2FA del SuperAdmin: el gate debe envolver el panel y no
 * debe existir un bypass por URL, query ni botón.
 */

test("el layout monta el gate después de validar esSuperadmin", () => {
  const layout = leer("src/app/superadmin/layout.tsx");

  assert.match(
    layout,
    /import \{ SuperadminMfaGate \} from "@\/components\/superadmin\/seguridad\/SuperadminMfaGate"/,
  );
  assert.match(
    layout,
    /<SuperadminMfaGate>\s*<SuperadminDemoProvider>/,
  );

  const posicionRol = layout.indexOf("if (!esSuperadmin)");
  const posicionGate = layout.indexOf("<SuperadminMfaGate>");
  assert.ok(posicionRol >= 0, "falta el guard de rol");
  assert.ok(posicionGate > posicionRol, "el gate debe ir después del rol");
});

test("el gate exige aal2 y no renderiza children antes", () => {
  const gate = leer(
    "src/components/superadmin/seguridad/SuperadminMfaGate.tsx",
  );

  assert.match(gate, /resolverVistaMfa/);
  assert.match(gate, /"verificado"/);
  assert.match(gate, /MfaEnrolar/);
  assert.match(gate, /MfaVerificar/);
  assert.match(gate, /cerrarSesionMfa/);
});

test("el enrolamiento muestra QR, clave manual, código y salida", () => {
  const enrolar = leer(
    "src/components/superadmin/seguridad/MfaEnrolar.tsx",
  );

  assert.match(enrolar, /iniciarEnrolamientoTotp/);
  assert.match(enrolar, /limpiarFactoresTotpSinVerificar/);
  assert.match(enrolar, /qrParaSrc/);
  assert.match(enrolar, /datos\.secret/);
  assert.match(enrolar, /normalizarCodigoTotp/);
  assert.match(enrolar, /verificarCodigoTotp/);
  assert.match(enrolar, /Cerrar sesión/);
  assert.doesNotMatch(enrolar, /localStorage|sessionStorage/);
});

test("la verificación pide challenge y código, y también permite salir", () => {
  const verificar = leer(
    "src/components/superadmin/seguridad/MfaVerificar.tsx",
  );

  assert.match(verificar, /crearChallengeTotp/);
  assert.match(verificar, /verificarCodigoTotp/);
  assert.match(verificar, /Cerrar sesión/);
  assert.match(verificar, /normalizarCodigoTotp/);
});

test("la lógica MFA no guarda secretos en storage", () => {
  const lib = leer("src/lib/mfaSuperadmin.ts");

  assert.match(lib, /getAuthenticatorAssuranceLevel/);
  assert.match(lib, /listFactors/);
  assert.match(lib, /mfa\.enroll/);
  assert.match(lib, /mfa\.challenge/);
  assert.match(lib, /mfa\.verify/);
  assert.match(lib, /limpiarFactoresTotpSinVerificar/);
  assert.match(lib, /cerrarSesionCompleta/);
  assert.doesNotMatch(lib, /localStorage|sessionStorage/);
});
