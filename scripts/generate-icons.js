/**
 * Genera los iconos PWA de CrediControl ("Libreta") sin dependencias externas.
 * Marca: hoja de libreta inclinada -6° sobre verde tinta, con renglones.
 * Uso: node scripts/generate-icons.js
 */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

/* ------------------------------ PNG encoder ------------------------------ */
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = (c >>> 8) ^ CRC_TABLE[(c ^ buf[i]) & 0xff];
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, data.length + 8)), data.length + 8);
  return out;
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.writeUInt8(8, 8); // bit depth
  ihdr.writeUInt8(6, 9); // RGBA
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/* ---------------------------------- Arte --------------------------------- */
const COLORS = {
  accent: [12, 92, 70],
  page: [244, 241, 233],
  amber: [185, 122, 20],
};

function insideRoundedRect(px, py, cx, cy, w, h, r, angle) {
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const dx = px - cx;
  const dy = py - cy;
  const x = dx * cos - dy * sin;
  const y = dx * sin + dy * cos;
  const hw = w / 2;
  const hh = h / 2;
  if (Math.abs(x) > hw || Math.abs(y) > hh) return false;
  const qx = Math.abs(x) - (hw - r);
  const qy = Math.abs(y) - (hh - r);
  if (qx <= 0 || qy <= 0) return true;
  return qx * qx + qy * qy <= r * r;
}

function makeIcon(size, { maskable = false, bleed = false } = {}) {
  const SS = 3; // supersampling
  const rgba = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;

  const inset = maskable ? size * 0.02 : 0;
  const bgRadius = maskable || bleed ? 0 : size * 0.225;
  const pageW = size * (maskable ? 0.44 : 0.5);
  const pageH = size * (maskable ? 0.5 : 0.57);
  const pageR = size * 0.045;
  const tilt = (-6 * Math.PI) / 180;
  const pageCx = cx;
  const pageCy = cy + size * 0.005;

  const ruleH = size * 0.036;
  const ruleR = ruleH / 2;
  const ruleX = pageCx - size * 0.005;
  const rules = [
    { y: pageCy - pageH * 0.235, w: pageW * 0.62 },
    { y: pageCy, w: pageW * 0.62 },
    { y: pageCy + pageH * 0.235, w: pageW * 0.4 },
  ];
  const dotR = size * 0.028;
  const dotCx = pageCx + pageW * 0.255;
  const dotCy = pageCy + pageH * 0.235;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS;
          const py = y + (sy + 0.5) / SS;

          let color = null;
          let alpha = 255;

          const inBg = insideRoundedRect(
            px,
            py,
            cx,
            cy,
            size - inset * 2,
            size - inset * 2,
            bgRadius,
            0
          );

          if (!inBg) {
            alpha = 0;
          } else {
            color = COLORS.accent;
            if (insideRoundedRect(px, py, pageCx, pageCy, pageW, pageH, pageR, tilt)) {
              color = COLORS.page;
              for (const rule of rules) {
                // los renglones están rotados con la hoja
                const dx = px - pageCx;
                const dy = py - pageCy;
                const cos = Math.cos(-tilt);
                const sin = Math.sin(-tilt);
                const lx = dx * cos - dy * sin + pageCx;
                const ly = dx * sin + dy * cos + pageCy;
                if (
                  insideRoundedRect(lx, ly, ruleX, rule.y, rule.w, ruleH, ruleR, 0)
                ) {
                  color = COLORS.accent;
                }
              }
              if (Math.hypot(px - dotCx, py - dotCy) <= dotR) color = COLORS.amber;
            }
          }

          const coverage = alpha / 255;
          r += color ? color[0] * coverage : 0;
          g += color ? color[1] * coverage : 0;
          b += color ? color[2] * coverage : 0;
          a += alpha;
        }
      }
      const n = SS * SS;
      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(r / n);
      rgba[idx + 1] = Math.round(g / n);
      rgba[idx + 2] = Math.round(b / n);
      rgba[idx + 3] = Math.round(a / n);
    }
  }
  return encodePng(size, size, rgba);
}

/* --------------------------------- Salida -------------------------------- */
const iconsDir = path.join(__dirname, "..", "public", "icons");
fs.mkdirSync(iconsDir, { recursive: true });
const publicDir = path.join(__dirname, "..", "public");

const png192 = makeIcon(192);
const png512 = makeIcon(512);
const pngMaskable = makeIcon(512, { maskable: true });
const pngApple = makeIcon(180, { bleed: true, maskable: true });
const pngFavicon = makeIcon(48, { bleed: true });

fs.writeFileSync(path.join(iconsDir, "icon-192x192.png"), png192);
fs.writeFileSync(path.join(iconsDir, "icon-512x512.png"), png512);
fs.writeFileSync(path.join(iconsDir, "icon-maskable-512x512.png"), pngMaskable);
fs.writeFileSync(path.join(iconsDir, "apple-touch-icon.png"), pngApple);

// favicon.ico con payload PNG (soportado por navegadores modernos)
const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0);
icoHeader.writeUInt16LE(1, 2);
icoHeader.writeUInt16LE(1, 4);
const entry = Buffer.alloc(16);
entry.writeUInt8(48, 0);
entry.writeUInt8(48, 1);
entry.writeUInt8(0, 2);
entry.writeUInt8(0, 3);
entry.writeUInt16LE(1, 4);
entry.writeUInt16LE(32, 6);
entry.writeUInt32LE(pngFavicon.length, 8);
entry.writeUInt32LE(22, 12);
fs.writeFileSync(path.join(publicDir, "favicon.ico"), Buffer.concat([icoHeader, entry, pngFavicon]));

console.log("Iconos generados: 192, 512, maskable, apple-touch y favicon.ico");
