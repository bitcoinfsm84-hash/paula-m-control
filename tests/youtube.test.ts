import { test } from "node:test";
import assert from "node:assert/strict";

import {
  analizarEnlaceYouTube,
  extraerVideoId,
  urlCanonicaYouTube,
  urlEmbedYouTube,
  urlMiniaturaYouTube,
} from "../src/lib/youtube.ts";

/**
 * El link que pega Superadmin es datos no confiables: solo se publica el id de
 * 11 caracteres y el iframe usa una URL canónica de YouTube.
 */

const ID = "dQw4w9WgXcQ";

test("acepta las formas habituales de YouTube", () => {
  const entradas = [
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&t=42s`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://music.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}?si=abc`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/embed/${ID}`,
    `https://www.youtube.com/live/${ID}`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
    ID,
  ];

  for (const entrada of entradas) {
    assert.equal(extraerVideoId(entrada), ID, `no reconoció: ${entrada}`);
  }
});

test("rechaza hosts, ids y protocolos inválidos", () => {
  const invalidos = [
    "",
    "   ",
    "https://vimeo.com/123456789",
    `https://youtube.com.evil.com/watch?v=${ID}`,
    "https://www.youtube.com/watch?v=123",
    "https://www.youtube.com/playlist?list=PL123",
    "https://www.youtube.com/watch",
    "javascript:alert(1)",
    `ftp://youtube.com/watch?v=${ID}`,
    `https://youtube.com/shorts/${ID}x`,
  ];

  for (const entrada of invalidos) {
    assert.equal(extraerVideoId(entrada), null, `debió rechazar: ${entrada}`);
  }
});

test("analizar devuelve la URL canónica y no la original", () => {
  const analisis = analizarEnlaceYouTube(
    `https://youtu.be/${ID}?si=tracking&t=10`,
  );
  assert.ok(analisis);
  assert.equal(analisis?.videoId, ID);
  assert.equal(analisis?.url, urlCanonicaYouTube(ID));
  assert.equal(analisis?.url, `https://www.youtube.com/watch?v=${ID}`);
});

test("las URLs de miniatura y embed usan el id validado", () => {
  assert.equal(
    urlMiniaturaYouTube(ID),
    `https://i.ytimg.com/vi/${ID}/hqdefault.jpg`,
  );
  assert.equal(
    urlEmbedYouTube(ID),
    `https://www.youtube-nocookie.com/embed/${ID}?autoplay=1&rel=0`,
  );
});
