import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("el botón flotante usa el verde y el glifo de WhatsApp", () => {
  const fuente = leer("src/components/landing/whatsapp-flotante.tsx");

  assert.match(fuente, /#25D366/);
  assert.match(fuente, /text-white/);
  assert.match(fuente, /function IconoWhatsApp/);
  assert.match(fuente, /viewBox="0 0 24 24"/);
  assert.match(fuente, /h-14 w-14/);
  assert.match(fuente, /aria-label=\{`Escribir por WhatsApp a \$\{nombreNegocio\}`\}/);
  assert.match(fuente, /href=\{href\}/);
});
