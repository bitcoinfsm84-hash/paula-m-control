import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("coordina sync una vez sin tocar el motor", () => {
  const helper = leer("src/lib/syncCoordinar.ts");
  const carga = leer("src/components/auth/CargaInicialDatos.tsx");
  const acceso = leer("src/components/auth/AccesoProvider.tsx");

  assert.match(helper, /COOLDOWN_MS/);
  assert.match(helper, /enCurso/);
  assert.match(helper, /force/);
  assert.match(carga, /sincronizarUnaVez/);
  assert.match(acceso, /sincronizarUnaVez/);
});

test("no quedan dos botones/badges de sync en el shell", () => {
  const header = leer("src/components/layout/app-header.tsx");
  const rail = leer("src/components/layout/rail-nav.tsx");

  assert.equal((header.match(/<BotonSincronizar\s*\/>/g) ?? []).length, 1);
  assert.equal((header.match(/<SyncBadge/g) ?? []).length, 1);
  assert.doesNotMatch(rail, /<SyncBadge/);
});

test("las capas de sesión comparten la guarda de redirección", () => {
  const authGate = leer("src/components/auth/AuthGate.tsx");
  const sessionGuard = leer("src/components/auth/SessionGuard.tsx");
  const login = leer("src/app/login/page.tsx");

  assert.match(authGate, /redirigirUnaVez/);
  assert.match(sessionGuard, /recargarUnaVez/);
  assert.match(login, /redirigirUnaVez/);
});

test("el pie de la landing usa el texto pedido y no la barra repetida", () => {
  const view = leer("src/components/landing/landing-publica-view.tsx");
  const page = leer("src/app/[slug]/page.tsx");

  assert.match(view, /GADU Control, todos los derechos reservados\./);
  assert.match(view, /creado por Jacinto Cards/);
  assert.match(view, /Creá el tuyo/);
  assert.doesNotMatch(page, /página publicada con/);
  assert.doesNotMatch(page, />Instagram</);
});

test("productos y WhatsApp quedan compactos y con límite real", () => {
  const view = leer("src/components/landing/landing-publica-view.tsx");
  const flotante = leer("src/components/landing/whatsapp-flotante.tsx");

  assert.match(view, /object-top/);
  assert.match(view, /hasta 6 productos/);
  assert.doesNotMatch(view, /hasta 12 productos/);
  assert.match(flotante, /h-11 w-11/);
  assert.match(flotante, /rounded-full/);
  assert.doesNotMatch(flotante, />Escribinos</);
});

test("TikTok y Facebook están en editor, render y SQL", () => {
  const editor = leer("src/app/mi-pagina/page.tsx");
  const view = leer("src/components/landing/landing-publica-view.tsx");
  const landing = leer("src/lib/landing.ts");
  const sql = leer("supabase/sql/fase98-planes-freemium-pro-premium.sql");

  assert.match(editor, /landing-tiktok/);
  assert.match(view, /urlTikTok/);
  assert.match(view, /TikTok/);
  assert.match(landing, /urlTikTok/);
  assert.match(sql, /landing_tiktok/);
});

test("no se importan helpers duplicados sin trackear", () => {
  const archivos = [
    "src/components/auth/SessionGuard.tsx",
    "src/components/auth/AuthGate.tsx",
    "src/components/auth/AccesoProvider.tsx",
    "src/components/auth/CargaInicialDatos.tsx",
    "src/components/layout/sync-badge.tsx",
    "src/components/layout/boton-sincronizar.tsx",
    "src/app/login/page.tsx",
  ];
  for (const archivo of archivos) {
    const fuente = leer(archivo);
    assert.doesNotMatch(fuente, /@\/lib\/(redireccion|syncCoordinar)/, archivo);
  }
});
