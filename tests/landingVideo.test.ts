import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  LANDING_VACIA,
  normalizarLandingConfig,
  urlVideoLanding,
} from "../src/lib/landing.ts";

const ID = "dQw4w9WgXcQ";
const EMBED = `https://www.youtube-nocookie.com/embed/${ID}?autoplay=1&mute=1&playsinline=1&rel=0`;

test("urlVideoLanding acepta las formas de YouTube y devuelve el embed silenciado", () => {
  for (const enlace of [
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/embed/${ID}`,
  ]) {
    assert.equal(urlVideoLanding(enlace), EMBED);
  }
});

test("urlVideoLanding rechaza dominios y enlaces que no son YouTube", () => {
  for (const enlace of [
    "https://vimeo.com/123",
    `https://youtube.com.evil.com/watch?v=${ID}`,
    `https://www.youtube.com/watch?v=123`,
    "https://www.youtube.com/playlist?list=PL123",
    "",
    "no-es-una-url",
  ]) {
    assert.equal(urlVideoLanding(enlace), null);
  }
});

test("normalizarLandingConfig guarda la URL canónica y descarta videos inválidos", () => {
  const valido = normalizarLandingConfig({
    ...LANDING_VACIA,
    videoUrl: `https://youtu.be/${ID}`,
  });
  assert.equal(valido.videoUrl, `https://www.youtube.com/watch?v=${ID}`);

  const invalido = normalizarLandingConfig({
    ...LANDING_VACIA,
    videoUrl: "https://vimeo.com/123",
  });
  assert.equal(invalido.videoUrl, "");
});

test("el reproductor se monta diferido y con lazy loading", () => {
  const componente = readFileSync(
    new URL("../src/components/landing/video-landing.tsx", import.meta.url),
    "utf8",
  );
  assert.match(componente, /IntersectionObserver/);
  assert.match(componente, /rootMargin/);
  assert.match(componente, /loading="lazy"/);
  assert.match(componente, /autoplay/);
});

test("el input del editor y la sección pública están conectados", () => {
  const editor = readFileSync(
    new URL("../src/app/mi-pagina/page.tsx", import.meta.url),
    "utf8",
  );
  const vista = readFileSync(
    new URL("../src/components/landing/landing-publica-view.tsx", import.meta.url),
    "utf8",
  );

  assert.match(editor, /landing-video/);
  assert.match(editor, /VideoLanding/);
  assert.match(vista, /VideoLanding/);
  assert.match(vista, /tieneVideo/);
});

test("SQL Fase 97/98 y migración incremental incluyen landing_video_url", () => {
  const fase97 = readFileSync(
    new URL("../supabase/sql/fase97-plan-pro-landing.sql", import.meta.url),
    "utf8",
  );
  const fase98 = readFileSync(
    new URL("../supabase/sql/fase98-planes-freemium-pro-premium.sql", import.meta.url),
    "utf8",
  );
  const migracion = readFileSync(
    new URL(
      "../supabase/migrations/20270141070000_landing_video_url.sql",
      import.meta.url,
    ),
    "utf8",
  );

  for (const sql of [fase97, fase98, migracion]) {
    assert.match(sql, /landing_video_url/);
  }
  assert.match(fase98, /'video_url', v_fila\.landing_video_url/);
  assert.match(migracion, /notify pgrst, 'reload schema';/);
});
