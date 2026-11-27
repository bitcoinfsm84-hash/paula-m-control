import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("ManualOperativo existe y exporta componente", () => {
  const archivo = readFileSync(
    new URL("../src/components/manual/ManualOperativo.tsx", import.meta.url),
    "utf8",
  );
  assert.match(archivo, /export function ManualOperativo/);
  assert.match(archivo, /Manual Operativo/);
});

test("secciones.tsx exporta funciones auxiliares", () => {
  const archivo = readFileSync(
    new URL("../src/components/manual/secciones.tsx", import.meta.url),
    "utf8",
  );
  assert.match(archivo, /export function Seccion/);
  assert.match(archivo, /export function TablaPermisos/);
  assert.match(archivo, /ROL_ROWS/);
});

test("page.tsx de /cuenta/manual está configurado", () => {
  const archivo = readFileSync(
    new URL("../src/app/cuenta/manual/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(archivo, /ManualOperativo/);
  assert.match(archivo, /metadata/);
});

test("Footer legal incluye enlace al manual", () => {
  const archivo = readFileSync(
    new URL("../src/components/layout/app-shell.tsx", import.meta.url),
    "utf8",
  );
  assert.match(archivo, /Manual/);
  assert.match(archivo, /\/cuenta\/manual/);
});

test("Manual usa los tokens correctos de la app", () => {
  const archivo = readFileSync(
    new URL("../src/components/manual/ManualOperativo.tsx", import.meta.url),
    "utf8",
  );
  // Verifica uso de clases de Tailwind que usan los tokens
  assert.match(archivo, /text-ink/);
  assert.match(archivo, /text-ink-3/);
  assert.match(archivo, /bg-surface/);
  assert.match(archivo, /border-line/);
});

test("Manual tiene todos los íconos de secciones", () => {
  const archivo = readFileSync(
    new URL("../src/components/manual/ManualOperativo.tsx", import.meta.url),
    "utf8",
  );
  assert.match(archivo, /primeros-pasos/);
  assert.match(archivo, /roles-permisos/);
  assert.match(archivo, /duena/);
  assert.match(archivo, /empleada/);
  assert.match(archivo, /revendedora/);
  assert.match(archivo, /catalogo-publico/);
  assert.match(archivo, /seguridad-respaldo/);
});