/**
 * Genera `src/app/paletas.css` desde `src/lib/paletas.ts`.
 *
 * Uso: npm run paletas:css
 *
 * Node 24 ejecuta TypeScript quitando los tipos, así que este script puede
 * importar el módulo puro sin compilar nada.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, resolve } from "node:path";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "..");
const destino = resolve(raiz, "src/app/paletas.css");

const modulo = pathToFileURL(resolve(raiz, "src/lib/paletas.ts")).href;
const { generarCssPaletas, PALETAS, PALETAS_CATALOGO } = await import(modulo);

const css = generarCssPaletas();
writeFileSync(destino, css, "utf8");

console.log(
  `paletas.css generado: ${PALETAS.length} paletas de la app (${PALETAS.length * 2} bloques) + ` +
    `${PALETAS_CATALOGO.length} del catálogo (${PALETAS_CATALOGO.length * 2} bloques).`,
);
