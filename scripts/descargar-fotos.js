#!/usr/bin/env node
/**
 * Descarga el set local de fotos del catálogo (Fase 13).
 *
 * - Intenta primero Unsplash; si el CDN limita/bloquea, usa Pexels como
 *   fallback. El resultado final son archivos locales en public/catalogo/.
 * - 25 fotos verticales 4:5, agrupadas por categoría.
 * - No requiere API key ni dependencias: usa fetch nativo de Node 18+.
 *
 * Uso:
 *   node scripts/descargar-fotos.js
 *   node scripts/descargar-fotos.js --force   # vuelve a bajar todo
 */

const fs = require("node:fs/promises");
const path = require("node:path");

const DESTINO = path.join(process.cwd(), "public", "catalogo");
const FORCE = process.argv.includes("--force");

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const UNSPLASH = (id) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=800&h=1000&q=80`;

const PEXELS = (id) =>
  `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg` +
  "?auto=compress&cs=tinysrgb&w=800&h=1000&fit=crop";

/** 25 archivos: 5 por categoría. */
const FOTOS = [
  // Ropa (5)
  { archivo: "ropa-1.jpg", unsplash: "1521572163474-6864f9cf17ab", pexels: 1926769 },
  { archivo: "ropa-2.jpg", unsplash: "1515886657613-9f3515b0c78f", pexels: 985635 },
  { archivo: "ropa-3.jpg", unsplash: "1490481651871-ab68de25d43d", pexels: 994523 },
  { archivo: "ropa-4.jpg", unsplash: "1539109136881-3be0616acf4b", pexels: 1488463 },
  { archivo: "ropa-5.jpg", unsplash: "1483985988355-763728e1935b", pexels: 291762 },

  // Carteras / accesorios (5)
  { archivo: "cartera-1.jpg", unsplash: "1584917865442-de89df76afd3", pexels: 1152077 },
  { archivo: "cartera-2.jpg", unsplash: "1548036328-c9fa89d128fa", pexels: 904350 },
  { archivo: "cartera-3.jpg", unsplash: "1566150905458-1bf1fc113f0d", pexels: 1598505 },
  { archivo: "cartera-4.jpg", unsplash: "1535632066927-ab7c9ab60908", pexels: 932401 },
  { archivo: "cartera-5.jpg", unsplash: "1601924994987-69e26d50dc26", pexels: 1294886 },

  // Calzado (5)
  { archivo: "zapatilla-1.jpg", unsplash: "1549298916-b41d501d3772", pexels: 2529148 },
  { archivo: "zapatilla-2.jpg", unsplash: "1600185365926-3a2ce3cdb9eb", pexels: 267301 },
  { archivo: "zapatilla-3.jpg", unsplash: "1600269452121-4f2416e55c28", pexels: 1464625 },
  { archivo: "zapatilla-4.jpg", unsplash: "1542291026-7eec264c27ff", pexels: 1598508 },
  { archivo: "zapatilla-5.jpg", unsplash: "1491553895911-0055eca6402d", pexels: 292999 },

  // Perfumes (5)
  { archivo: "perfume-1.jpg", unsplash: "1541643600914-78b084683601", pexels: 965990 },
  { archivo: "perfume-2.jpg", unsplash: "1594035910387-fea47794261f", pexels: 1961795 },
  { archivo: "perfume-3.jpg", unsplash: "1523293182086-7651a899d37f", pexels: 3059609 },
  { archivo: "perfume-4.jpg", unsplash: "1615634260167-c8cdede054de", pexels: 4210372 },
  { archivo: "perfume-5.jpg", unsplash: "1592945403244-b3fbafd7f539", pexels: 3112004 },

  // Hogar (5)
  { archivo: "hogar-1.jpg", unsplash: "1513519245088-0e12902e5a38", pexels: 1571460 },
  { archivo: "hogar-2.jpg", unsplash: "1519710164239-da123dc03ef4", pexels: 1643383 },
  { archivo: "hogar-3.jpg", unsplash: "1616486338812-3dadae4b4ace", pexels: 1866149 },
  { archivo: "hogar-4.jpg", unsplash: "1555041469-a586c61ea9bc", pexels: 2082087 },
  { archivo: "hogar-5.jpg", unsplash: "1524758631624-e2822e304c36", pexels: 276724 },
];

async function descargar(url) {
  const respuesta = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "image/*" },
    redirect: "follow",
    signal: AbortSignal.timeout(30_000),
  });

  if (!respuesta.ok) {
    throw new Error(`HTTP ${respuesta.status}`);
  }

  const tipo = respuesta.headers.get("content-type") ?? "";
  if (!tipo.startsWith("image/")) {
    throw new Error(`content-type inesperado: ${tipo || "vacío"}`);
  }

  const buffer = Buffer.from(await respuesta.arrayBuffer());
  if (buffer.length < 15_000) {
    throw new Error(`archivo demasiado chico (${buffer.length} bytes)`);
  }

  return buffer;
}

async function intentar(fuente, url) {
  for (let intento = 1; intento <= 2; intento += 1) {
    try {
      return await descargar(url);
    } catch (error) {
      if (intento === 2) {
        throw new Error(`${fuente}: ${error.message}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
  }
  throw new Error(`${fuente}: sin resultado`);
}

async function main() {
  await fs.mkdir(DESTINO, { recursive: true });

  let bajadas = 0;
  let saltadas = 0;
  const errores = [];

  for (const foto of FOTOS) {
    const destino = path.join(DESTINO, foto.archivo);

    if (!FORCE) {
      try {
        const actual = await fs.stat(destino);
        if (actual.size > 15_000) {
          saltadas += 1;
          console.log(`↷ ${foto.archivo} ya existe (${actual.size} bytes)`);
          continue;
        }
      } catch {
        // no existe: seguir
      }
    }

    const candidatas = [
      ["Unsplash", UNSPLASH(foto.unsplash)],
      ["Pexels", PEXELS(foto.pexels)],
    ];

    let buffer = null;
    let usada = "";

    for (const [fuente, url] of candidatas) {
      try {
        buffer = await intentar(fuente, url);
        usada = fuente;
        break;
      } catch (error) {
        console.warn(`  ${foto.archivo}: ${error.message}`);
      }
    }

    if (!buffer) {
      errores.push(foto.archivo);
      console.error(`✗ ${foto.archivo}: no se pudo descargar`);
      continue;
    }

    await fs.writeFile(destino, buffer);
    bajadas += 1;
    console.log(`✓ ${foto.archivo} (${usada}, ${Math.round(buffer.length / 1024)} KB)`);
  }

  console.log(
    `\nListo: ${bajadas} nuevas, ${saltadas} existentes, ${errores.length} errores.`,
  );

  if (errores.length > 0) {
    console.error("Faltan:", errores.join(", "));
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("Error fatal:", error);
  process.exitCode = 1;
});
