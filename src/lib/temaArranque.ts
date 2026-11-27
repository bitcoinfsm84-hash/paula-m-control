import {
  ALIAS_LEGACY,
  PALETAS,
  TEMA_COLOR_DEFAULT,
  tokensDesdePaleta,
} from "./paletas.ts";

/**
 * Script anti-flash del tema (E2).
 *
 * Se ejecuta de forma bloqueante en el `<head>`, antes del primer paint, así
 * la página no se dibuja con la paleta o el modo equivocados. Todo se genera
 * acá a partir de `src/lib/paletas.ts`: si se agrega una paleta, el script la
 * conoce sin tocar el layout (y sin listas duplicadas a mano).
 *
 * Contrato:
 *  - lee `cc-tema` (light | dark | system) y `cc-tema-color` (id de paleta);
 *  - migra ids viejos (`cielo`, `ambar`, `grafito`) y los reescribe;
 *  - aplica `.dark` y `data-tema` en `<html>` **antes** del primer paint;
 *  - actualiza `meta[theme-color]` si ya existe (si no, lo hace `useTheme`);
 *  - nunca toca `data-neu` (queda en "off" por defecto, como manda la Fase 0).
 *
 * Es puro en el servidor: no accede a `window` al construirse, sólo devuelve
 * el texto del script.
 */

const PREFERENCIAS = ["light", "dark", "system"] as const;

interface DatosArranque {
  ids: string[];
  alias: Record<string, string>;
  meta: Record<string, { claro: string; oscuro: string }>;
  defecto: string;
  pref: readonly string[];
}

/** Datos que el script necesita, derivados del registro de paletas. */
function datosArranque(): DatosArranque {
  const meta: DatosArranque["meta"] = {};
  for (const paleta of PALETAS) {
    meta[paleta.id] = {
      claro: tokensDesdePaleta(paleta, "dia").accent,
      oscuro: tokensDesdePaleta(paleta, "noche").paper,
    };
  }

  return {
    ids: PALETAS.map((paleta) => paleta.id),
    alias: { ...ALIAS_LEGACY },
    meta,
    defecto: TEMA_COLOR_DEFAULT,
    pref: PREFERENCIAS,
  };
}

/** Escapa `</script>` y compañía: el JSON vive dentro de una etiqueta script. */
function jsonSeguro(valor: unknown): string {
  return JSON.stringify(valor).replace(/</g, "\\u003c");
}

/**
 * Devuelve el JS (sin `<script>`) que resuelve tema y paleta antes del paint.
 * Mantener esta lógica en sintonía con `useTheme` (theme-toggle.tsx).
 */
export function scriptArranqueTema(): string {
  const datos = jsonSeguro(datosArranque());

  return [
    "(function(){try{",
    `var D=${datos};`,
    "var r=document.documentElement;",
    'var t=localStorage.getItem("cc-tema");',
    'var m=(t==="light"||t==="dark"||t==="system")?t:"light";',
    'var oscuro=m==="dark"||(m==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);',
    'r.classList.toggle("dark",oscuro);',
    'var c=localStorage.getItem("cc-tema-color");',
    "var p=(D.ids.indexOf(c)>=0)?c:(D.alias[c]||D.defecto);",
    'if(c&&p!==c){localStorage.setItem("cc-tema-color",p);}',
    'r.setAttribute("data-tema",p);',
    "var par=D.meta[p];",
    'var meta=document.querySelector(\'meta[name="theme-color"]\');',
    "if(meta&&par){meta.setAttribute(\"content\",oscuro?par.oscuro:par.claro);}",
    "}catch(e){}})();",
  ].join("");
}
