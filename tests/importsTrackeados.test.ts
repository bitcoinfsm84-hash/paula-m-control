import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Regresión del build de Vercel.
 *
 * `AuthGate`/`SessionGuard` importaban `@/lib/redireccion` y
 * `@/lib/syncCoordinar`, dos archivos que nunca se commitearon: en Vercel
 * (build desde git) no existen y el build falla con "module not found".
 *
 * Ahora los helpers viven en módulos **trackeados** (`@/lib/ingreso` y
 * `@/lib/backgroundSync`). Estas pruebas impiden que vuelvan las rutas viejas.
 */

const RAIZ = fileURLToPath(new URL("../src", import.meta.url));

function archivosFuente(dir: string): string[] {
  const salida: string[] = [];
  for (const entrada of readdirSync(dir)) {
    const completo = join(dir, entrada);
    if (statSync(completo).isDirectory()) {
      salida.push(...archivosFuente(completo));
      continue;
    }
    if (entrada.endsWith(".ts") || entrada.endsWith(".tsx")) {
      salida.push(completo);
    }
  }
  return salida;
}

const fuentes = archivosFuente(RAIZ);

function leer(rutaRelativa: string): string {
  return readFileSync(join(RAIZ, rutaRelativa), "utf8");
}

test("nadie importa los módulos que no estaban en el commit", () => {
  const prohibidos = [
    "@/lib/redireccion",
    "@/lib/syncCoordinar",
  ];

  for (const archivo of fuentes) {
    const codigo = readFileSync(archivo, "utf8");
    for (const ruta of prohibidos) {
      assert.equal(
        codigo.includes(ruta),
        false,
        `${archivo.replace(RAIZ, "src")} sigue importando ${ruta}`,
      );
    }
  }
});

test("redirigir/recargar viven en el módulo trackeado de ingreso", () => {
  const ingreso = leer("lib/ingreso.ts");
  assert.match(ingreso, /export function redirigirUnaVez/);
  assert.match(ingreso, /export function recargarUnaVez/);

  const authGate = leer("components/auth/AuthGate.tsx");
  assert.match(
    authGate,
    /import \{ redirigirUnaVez \} from "@\/lib\/ingreso"/,
  );

  const sessionGuard = leer("components/auth/SessionGuard.tsx");
  assert.match(
    sessionGuard,
    /import \{[^}]*recargarUnaVez[^}]*redirigirUnaVez[^}]*\} from "@\/lib\/ingreso"/s,
  );
});

test("sincronizarUnaVez vive en backgroundSync (trackeado)", () => {
  const background = leer("lib/backgroundSync.ts");
  assert.match(background, /export function sincronizarUnaVez/);
  assert.match(background, /COOLDOWN_MS\s*=\s*4_000/);
  assert.match(background, /sincronizarAhora/);

  const sessionGuard = leer("components/auth/SessionGuard.tsx");
  assert.match(
    sessionGuard,
    /import \{ sincronizarUnaVez \} from "@\/lib\/backgroundSync"/,
  );
});

test("todos los consumidores usan el módulo trackeado", () => {
  const consumidores = [
    "app/login/page.tsx",
    "components/auth/AccesoProvider.tsx",
    "components/auth/CargaInicialDatos.tsx",
    "components/layout/boton-sincronizar.tsx",
    "components/layout/sync-badge.tsx",
  ];

  for (const relativo of consumidores) {
    const codigo = leer(relativo);
    assert.match(
      codigo,
      /from "@\/lib\/(ingreso|backgroundSync)"/,
      `${relativo} debería importar de un módulo trackeado`,
    );
  }
});
