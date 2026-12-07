import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("ToastNoPublicada: glassmorphism, aviso y CTA que abre Plan Pro", () => {
  const view = leer("src/components/landing/landing-publica-view.tsx");

  // Componente exportado y con guarda: sin aviso no renderiza nada.
  assert.match(view, /export function ToastNoPublicada/);
  assert.match(view, /if \(!sinPublicar\) return null;/);

  // Estética glassmorphism compacta, fija abajo y por encima del contenido.
  assert.match(view, /glass-panel/);
  assert.match(view, /border border-line\/80/);
  assert.match(view, /shadow-sheet/);
  assert.match(view, /rounded-xl/);
  assert.match(view, /fixed inset-x-4 bottom-4/);
  assert.match(view, /z-50/);
  assert.match(view, /md:bottom-6/);
  assert.match(view, /data-testid="landing-toast-no-publicada"/);

  // Contenido: aviso de no publicada + botón Publicar con Rocket.
  assert.match(view, /AlertCircle/);
  assert.match(view, /Landing no publicada/);
  assert.match(view, /Activa el Plan Pro/);
  assert.match(view, /<Rocket/);
  assert.match(view, /onClick=\{\(\) => onPublicar\?\.\(\)\}/);
  assert.match(view, /Publicar/);
});

test("LandingPublicaView monta el aviso y no toca Founder/Pro", () => {
  const view = leer("src/components/landing/landing-publica-view.tsx");

  // Props opcionales con default seguro: la landing pública real no lo muestra.
  assert.match(view, /sinPublicar\?: boolean;/);
  assert.match(view, /onPublicar\?: \(\) => void;/);
  assert.match(view, /sinPublicar = false/);

  // El toast se renderiza una sola vez en la vista (el guard vive adentro).
  assert.equal(view.match(/<ToastNoPublicada/g)?.length, 1);
  assert.match(view, /<ToastNoPublicada[\s\S]{0,160}landing=\{landing\}/);

  // Una sola barra final: sin footer duplicado.
  assert.equal(view.match(/<FooterLanding/g)?.length, 1);
});

test("la landing pública real (/[slug]) nunca muestra el aviso", () => {
  const slug = leer("src/app/[slug]/page.tsx");

  assert.match(slug, /<LandingPublicaView/);
  assert.ok(!/sinPublicar=/.test(slug), "la ruta pública no pasa sinPublicar");
});
