import { test } from "node:test";
import assert from "node:assert/strict";

import {
  errorSlugFormulario,
  mensajeErrorAlta,
  mensajeExitoAlta,
} from "../src/lib/onboarding.ts";

/**
 * Tests puros del onboarding (Fase 3-A).
 *
 * No repiten los tests de reglas de slug de `lib/negocio.ts`: acá se cubre la
 * traducción a mensajes y la validación local que usa el formulario, que es la
 * parte que la persona ve cuando algo sale mal.
 */

test("el link público vacío o inválido muestra un error claro", () => {
  for (const valor of ["", "   ", null, undefined]) {
    assert.equal(
      errorSlugFormulario(valor),
      "Elegí el link de tu catálogo.",
      `esperaba error para ${String(valor)}`,
    );
  }

  assert.equal(errorSlugFormulario("mi-negocio"), null);
  assert.equal(errorSlugFormulario("  mi-negocio  "), null);
  assert.equal(errorSlugFormulario("couture2"), null);

  for (const valor of ["MI-NEGOCIO", "con espacio", "paula_m", "a--b", "a".repeat(61)]) {
    const error = errorSlugFormulario(valor);
    assert.ok(error && error.includes("minúsculas"), `esperaba error para ${valor}`);
  }
});

test("el slug duplicado tiene el mensaje exacto para la clienta", () => {
  assert.equal(
    mensajeErrorAlta({ motivo: "slug_duplicado" }),
    "Ese link ya está en uso. Probá con otro.",
  );
});

test("sin sesión y sin SQL explican cómo seguir", () => {
  assert.ok(
    mensajeErrorAlta({ motivo: "sin_sesion" }).toLowerCase().includes("sesión"),
  );
  assert.ok(mensajeErrorAlta({ motivo: "sin_sql" }).includes("SQL"));
});

test("un error desconocido conserva el detalle o cae en un mensaje humano", () => {
  assert.equal(
    mensajeErrorAlta({ motivo: "error", error: "  Falló la red.  " }),
    "Falló la red.",
  );
  assert.equal(
    mensajeErrorAlta({ motivo: "error", error: "   " }),
    "No pudimos crear tu negocio. Probá de nuevo en unos segundos.",
  );
  assert.equal(
    mensajeErrorAlta({ motivo: null, error: null }),
    "No pudimos crear tu negocio. Probá de nuevo en unos segundos.",
  );
});

test("el éxito muestra el link del catálogo cuando existe", () => {
  const mensaje = mensajeExitoAlta(false, "couture-boutique");
  assert.ok(mensaje.includes("/catalogo/couture-boutique"));
  assert.ok(mensaje.includes("negocio"));
});

test("sin catálogo avisa que falta la Fase 2.1 y no inventa links", () => {
  const sinCatalogo = mensajeExitoAlta(true, null);
  assert.ok(sinCatalogo.includes("Fase 2.1"));
  assert.equal(sinCatalogo.includes("/catalogo/null"), false);

  const sinSlug = mensajeExitoAlta(false, "");
  assert.ok(sinSlug.includes("productos"));
  assert.equal(sinSlug.includes("/catalogo/"), false);
});
