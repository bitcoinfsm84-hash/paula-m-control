import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

/**
 * Contratos de UI de /mi-pagina y landing pública.
 *
 * Sin runner DOM, blindamos las piezas de mayor riesgo: swatches con color,
 * modo Día/Noche del negocio, reseñas opcionales, logo heredado protegido y
 * máximo de 6 destacados.
 */

test("/mi-pagina muestra swatches y respeta el modo del negocio", () => {
  const fuente = leer("src/app/mi-pagina/page.tsx");

  assert.match(fuente, /muestraTemaLanding/);
  assert.match(fuente, /backgroundColor: `rgb\(\$\{muestra\.paper\}\)`/);
  assert.match(fuente, /modoPrevia/);
  assert.match(fuente, /negocio\.modoCatalogo/);
  assert.match(fuente, /aria-label="Previsualizar landing en día o noche"/);
});

test("/mi-pagina permite reseñas opcionales y protege el logo heredado", () => {
  const fuente = leer("src/app/mi-pagina/page.tsx");

  assert.match(fuente, /Mostrar reseñas en mi página/);
  assert.match(fuente, /LANDING_MAX_COMENTARIOS/);
  assert.match(fuente, /googleResenasUrl/);
  assert.match(fuente, /config\.comentarios\.map/);
  assert.match(fuente, /Mostrar carrusel de fotos/);
  assert.match(fuente, /LANDING_MAX_GALERIA/);
  assert.match(fuente, /Mostrar formulario de consulta/);
  assert.match(fuente, /tiposConsulta/);
  assert.match(fuente, /sugerencias-direccion/);
  assert.match(fuente, /Av\. Siempreviva 742/);
  assert.match(fuente, /Logo del negocio/);
  assert.match(fuente, /Protegido/);
  // El logo ya no se edita desde la landing.
  assert.doesNotMatch(fuente, /id="landing-logo"/);
  assert.doesNotMatch(fuente, /cambiar\("logoUrl"/);
});

test("el formulario de consulta pide teléfono validado y tipos de ayuda", () => {
  const fuente = leer("src/components/landing/consulta-whatsapp.tsx");
  const editor = leer("src/app/mi-pagina/page.tsx");
  const horarios = leer("src/lib/landing.ts");

  assert.match(fuente, /telefonoValido/);
  assert.match(fuente, /consulta-telefono/);
  assert.match(fuente, /telefonoCliente/);
  assert.match(editor, /Presupuesto, Turno, Envío a domicilio/);
  assert.match(editor, /EXTRAS_HORARIO/);
  assert.match(horarios, /Mañana y tarde/);
  assert.match(editor, /HORAS_HORARIO/);
  assert.match(editor, /Agregar turno/);
  assert.match(editor, /Armar con horas exactas/);
});

test("la landing pública corta a 6, tiene carruseles y no muestra QR", () => {
  const fuente = leer("src/components/landing/landing-publica-view.tsx");

  assert.match(fuente, /landing\.productos\.slice\(0, 6\)/);
  assert.match(fuente, /<CarruselLanding/);
  assert.match(fuente, /<GaleriaLanding/);
  assert.match(fuente, /<ConsultaWhatsApp/);
  assert.match(fuente, /if \(!landing\.mostrarResenas\) return null/);
  assert.match(fuente, /if \(!google && comentarios\.length === 0\) return null/);
  assert.match(fuente, /<ResenasLanding/);
  assert.doesNotMatch(fuente, /QrBloque|mostrarQr/);
});
