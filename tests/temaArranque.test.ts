import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { PALETAS, TEMA_COLOR_DEFAULT } from "../src/lib/paletas.ts";
import { scriptArranqueTema } from "../src/lib/temaArranque.ts";

/**
 * E2 — Anti-flash y selector de paletas.
 *
 * Además de revisar el texto, el script se **ejecuta** contra un DOM falso:
 * es la única forma barata de comprobar que resuelve modo, paleta legacy y
 * `system` antes del primer paint, sin levantar un navegador.
 */

const script = scriptArranqueTema();

const layout = readFileSync(
  new URL("../src/app/layout.tsx", import.meta.url),
  "utf8",
);
const picker = readFileSync(
  new URL("../src/components/ui/theme-toggle.tsx", import.meta.url),
  "utf8",
);
const cuenta = readFileSync(
  new URL("../src/app/cuenta/page.tsx", import.meta.url),
  "utf8",
);

/* -------------------------------------------------------------------------- */
/* DOM mínimo para ejecutar el script                                         */
/* -------------------------------------------------------------------------- */

interface Entorno {
  clases: Set<string>;
  atributos: Record<string, string>;
  guardado: Record<string, string>;
  documentElement: Record<string, unknown>;
  document: Record<string, unknown>;
  localStorage: Record<string, unknown>;
  window: Record<string, unknown>;
}

function entorno(
  datos: Record<string, string>,
  prefiereOscuro = false,
): Entorno {
  const guardado: Record<string, string> = { ...datos };
  const atributos: Record<string, string> = {};
  const clases = new Set<string>();

  const documentElement: Record<string, unknown> = {
    classList: {
      toggle(clase: string, on?: boolean) {
        if (on) clases.add(clase);
        else clases.delete(clase);
      },
      contains: (clase: string) => clases.has(clase),
    },
    setAttribute(clave: string, valor: string) {
      atributos[clave] = valor;
    },
    getAttribute: (clave: string) => atributos[clave] ?? null,
  };

  const document = {
    documentElement,
    // El script sólo busca el meta theme-color: sin tag, no debe romper.
    querySelector: () => null,
  };

  const localStorage = {
    getItem: (clave: string) => (clave in guardado ? guardado[clave] : null),
    setItem: (clave: string, valor: string) => {
      guardado[clave] = valor;
    },
  };

  const window = {
    matchMedia: () => ({ matches: prefiereOscuro }),
  };

  return {
    clases,
    atributos,
    guardado,
    documentElement,
    document,
    localStorage,
    window,
  };
}

function ejecutar(env: Entorno, texto: string = script): Entorno {
  // `new Function` no ve el scope del test: recibe el DOM falso por parámetro.
  const correr = new Function(
    "window",
    "document",
    "localStorage",
    texto,
  ) as (...args: unknown[]) => void;
  correr(env.window, env.document, env.localStorage);
  return env;
}

/* -------------------------------------------------------------------------- */
/* El script                                                                  */
/* -------------------------------------------------------------------------- */

test("el script anti-flash es JS válido y conoce todas las paletas", () => {
  assert.doesNotThrow(() => new Function(script), "el script no parsea");

  assert.match(script, /cc-tema/);
  assert.match(script, /cc-tema-color/);
  assert.match(script, /classList\.toggle\("dark"/);
  assert.match(script, /setAttribute\("data-tema"/);

  for (const paleta of PALETAS) {
    assert.ok(
      script.includes(`"${paleta.id}"`),
      `el script no conoce la paleta ${paleta.id}`,
    );
  }

  // Los alias viejos siguen viajando para no perder la elección guardada.
  for (const alias of ["cielo", "ambar", "grafito"]) {
    assert.ok(script.includes(`"${alias}"`), `falta el alias ${alias}`);
  }

  // `data-neu` es del relieve, no del tema: el script no lo toca.
  assert.doesNotMatch(script, /data-neu/);
});

test("respeta el modo guardado antes del primer paint", () => {
  const oscuro = ejecutar(entorno({ "cc-tema": "dark" }));
  assert.ok(oscuro.clases.has("dark"), "no aplicó la Noche");

  const claro = ejecutar(entorno({ "cc-tema": "light" }));
  assert.ok(!claro.clases.has("dark"), "aplicó Noche con preferencia clara");

  // Sin preferencia guardada el default es claro.
  const vacio = ejecutar(entorno({}));
  assert.ok(!vacio.clases.has("dark"));
  assert.equal(vacio.atributos["data-tema"], TEMA_COLOR_DEFAULT);
});

test("sigue a prefers-color-scheme cuando la preferencia es system", () => {
  const noche = ejecutar(entorno({ "cc-tema": "system" }, true));
  assert.ok(noche.clases.has("dark"));

  const dia = ejecutar(entorno({ "cc-tema": "system" }, false));
  assert.ok(!dia.clases.has("dark"));
});

test("migra los ids viejos y reescribe el localStorage", () => {
  const env = ejecutar(entorno({ "cc-tema-color": "cielo" }));
  assert.equal(env.atributos["data-tema"], "tinta");
  assert.equal(env.guardado["cc-tema-color"], "tinta");

  const ambar = ejecutar(entorno({ "cc-tema-color": "ambar" }));
  assert.equal(ambar.atributos["data-tema"], "noir");

  const grafito = ejecutar(entorno({ "cc-tema-color": "grafito" }));
  assert.equal(grafito.atributos["data-tema"], "noir");
});

test("un id desconocido cae en la paleta por defecto", () => {
  const env = ejecutar(entorno({ "cc-tema-color": "neon" }));
  assert.equal(env.atributos["data-tema"], TEMA_COLOR_DEFAULT);
  assert.equal(env.guardado["cc-tema-color"], TEMA_COLOR_DEFAULT);
});

test("acepta las 15 paletas sin tocar el valor guardado", () => {
  for (const paleta of PALETAS) {
    const env = ejecutar(entorno({ "cc-tema-color": paleta.id }));
    assert.equal(env.atributos["data-tema"], paleta.id);
    assert.equal(env.guardado["cc-tema-color"], paleta.id);
  }
});

test("si el almacenamiento está bloqueado no rompe la página", () => {
  const roto = {
    getItem: () => {
      throw new Error("bloqueado");
    },
    setItem: () => {
      throw new Error("bloqueado");
    },
  };
  assert.doesNotThrow(() => {
    const correr = new Function(
      "window",
      "document",
      "localStorage",
      script,
    ) as (...args: unknown[]) => void;
    correr(
      { matchMedia: () => ({ matches: false }) },
      {
        documentElement: {
          classList: { toggle() {} },
          setAttribute() {},
        },
        querySelector: () => null,
      },
      roto,
    );
  });
});

/* -------------------------------------------------------------------------- */
/* Cableado en el layout y las vistas                                         */
/* -------------------------------------------------------------------------- */

test("el layout usa el script generado y conserva los resguardos", () => {
  assert.match(layout, /scriptArranqueTema/);
  assert.match(layout, /const themeScript = scriptArranqueTema\(\)/);
  assert.match(layout, /dangerouslySetInnerHTML=\{\{ __html: themeScript \}\}/);
  assert.match(layout, /suppressHydrationWarning/);
  assert.match(layout, /data-neu="off"/);
  // Ya no hay una lista de alias escrita a mano en el layout.
  assert.doesNotMatch(layout, /cielo:\s*["']tinta["']/);
});

test("el selector agrupa por familia y avisa cuántas paletas hay", () => {
  for (const etiqueta of ["Clásicas", "Vivaces", "Gradiente"]) {
    assert.match(picker, new RegExp(`label: "${etiqueta}"`), `falta ${etiqueta}`);
  }
  assert.match(picker, /TEMAS_COLOR\.filter/);
  assert.match(picker, /\{opciones\.length\}/);
  assert.match(picker, /Cada paleta incluye Día y Noche/);
});

test("el selector muestra Día y Noche reales, sin hex a mano", () => {
  // La muestra de cada paleta se parte: día a la izquierda, noche a la derecha.
  assert.match(picker, /linear-gradient\(to right/);
  assert.match(picker, /tema\.paper/);
  assert.match(picker, /tema\.paperDark/);
  // Las de gradiente usan sus paradas.
  assert.match(picker, /tema\.gradientes/);
  // Ningún color hardcodeado.
  assert.doesNotMatch(picker, /#[0-9A-Fa-f]{6}\b/);
});

test("el selector es accesible: radiogroup, radio, aria-checked y foco", () => {
  assert.match(picker, /role="radiogroup"/);
  assert.match(picker, /aria-label="Tema de color"/);
  assert.match(picker, /role="radio"/);
  assert.match(picker, /aria-checked=\{activo\}/);
  assert.match(picker, /focus-ring/);
  assert.match(picker, /title=\{tema\.description\}/);
  assert.match(picker, /min-h-\[68px\]/);
});

test("la pantalla de cuenta ya no habla de cinco estilos", () => {
  assert.doesNotMatch(cuenta, /Cinco estilos/);
  assert.match(cuenta, /Quince paletas en tres familias/);
});
