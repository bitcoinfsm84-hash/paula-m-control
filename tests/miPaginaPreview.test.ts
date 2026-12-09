import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { debeMostrarAvisoNoPublicada } from "../src/lib/landing.ts";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("botón 'Vista previa' disponible en móvil y escritorio en mi-pagina", () => {
  const page = leer("src/app/mi-pagina/page.tsx");

  // Botón con icono de ojo, visible en todas las pantallas (sin md:hidden).
  assert.match(page, /Vista previa/);
  assert.match(page, /setVerPreview\(true\)/);
  assert.ok(
    !/className="md:hidden"[\s\S]{0,200}Vista previa/.test(page) &&
      !/Vista previa[\s\S]{0,200}className="md:hidden"/.test(page),
    "el botón Vista previa NO debe llevar md:hidden",
  );
  assert.match(page, /<Eye/);
});

test("el Sheet reutiliza vistaPrevia sin consultas extra y respeta el gating", () => {
  const page = leer("src/app/mi-pagina/page.tsx");

  // Se abre y cierra con el estado local del Sheet.
  assert.match(page, /<Sheet/);
  assert.match(page, /open=\{verPreview\}/);
  assert.match(page, /onClose=\{\(\) => setVerPreview\(false\)\}/);

  // La vista previa usa la landing ya memoizada (sin fetch adicional).
  assert.match(page, /landing=\{vistaPrevia\}/);
  assert.match(page, /preview/);

  // El aviso se decide con el helper puro y abre el modal de Plan Pro.
  assert.match(page, /sinPublicar=\{mostrarAvisoNoPublicada\}/);
  assert.match(page, /sinPublicar=\{mostrarAvisoNoPublicada && !verPreview\}/);
  assert.match(page, /onPublicar=\{\(\) => setPlanProAbierto\(true\)\}/);
});

test("el aviso solo aparece a Freemium sin publicar (tabla de verdad)", () => {
  // Freemium sin publicar: se muestra.
  assert.equal(
    debeMostrarAvisoNoPublicada({ liberaLanding: false, publicada: false }),
    true,
  );
  // Pro/Founder: nunca se muestra, aunque no esté publicada.
  assert.equal(
    debeMostrarAvisoNoPublicada({ liberaLanding: true, publicada: false }),
    false,
  );
  // Landing ya publicada: no hay aviso.
  assert.equal(
    debeMostrarAvisoNoPublicada({ liberaLanding: false, publicada: true }),
    false,
  );
  // Founder/Pro con landing publicada: tampoco.
  assert.equal(
    debeMostrarAvisoNoPublicada({ liberaLanding: true, publicada: true }),
    false,
  );
});
