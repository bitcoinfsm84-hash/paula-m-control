import { test } from "node:test";
import assert from "node:assert/strict";

import {
  agregarVideo,
  DESCRIPCION_VIDEO_MAX,
  etiquetaVideo,
  MAX_VIDEOS_LANDING,
  moverVideo,
  normalizarVideosLanding,
  quitarVideo,
  TITULO_VIDEO_MAX,
  videosCambiaron,
  videosParaNube,
  type VideoLanding,
} from "../src/lib/videosLanding.ts";

const A = "aaaaaaaaaaa";
const B = "bbbbbbbbbbb";
const C = "ccccccccccc";
const D = "ddddddddddd";

function video(videoId: string, titulo: string | null = null): VideoLanding {
  return { videoId, titulo, descripcion: null };
}

test("normaliza la forma de la base y la del editor", () => {
  const desdeBase = normalizarVideosLanding([
    { video_id: A, titulo: " Uno ", descripcion: " Detalle " },
    { video_id: B, titulo: null, descripcion: null },
  ]);
  assert.deepEqual(desdeBase, [
    { videoId: A, titulo: "Uno", descripcion: "Detalle" },
    { videoId: B, titulo: null, descripcion: null },
  ]);

  const desdeEditor = normalizarVideosLanding([{ videoId: C, titulo: "", descripcion: "" }]);
  assert.deepEqual(desdeEditor, [{ videoId: C, titulo: null, descripcion: null }]);
});

test("descarta ids inválidos, tolera basura y aplica el tope de 3", () => {
  assert.deepEqual(normalizarVideosLanding(null), []);
  assert.deepEqual(normalizarVideosLanding("no es una lista"), []);
  assert.deepEqual(
    normalizarVideosLanding([
      "texto",
      null,
      { video_id: "corto" },
      { video_id: "aaaaaaaaaaa!" },
      { video_id: A },
    ]),
    [{ videoId: A, titulo: null, descripcion: null }],
  );

  const cuatro = normalizarVideosLanding([
    { video_id: A },
    { video_id: B },
    { video_id: C },
    { video_id: D },
  ]);
  assert.equal(cuatro.length, MAX_VIDEOS_LANDING);
  assert.deepEqual(
    cuatro.map((item) => item.videoId),
    [A, B, C],
  );
});

test("un video repetido queda una sola vez, en su primera posición", () => {
  const lista = normalizarVideosLanding([
    { video_id: A, titulo: "primero" },
    { video_id: B },
    { video_id: A, titulo: "duplicado" },
  ]);
  assert.deepEqual(
    lista.map((item) => item.videoId),
    [A, B],
  );
  assert.equal(lista[0].titulo, "primero");
});

test("recorta título y descripción a sus topes", () => {
  const [larga] = normalizarVideosLanding([
    { video_id: A, titulo: "x".repeat(500), descripcion: "y".repeat(900) },
  ]);
  assert.equal(larga.titulo?.length, TITULO_VIDEO_MAX);
  assert.equal(larga.descripcion?.length, DESCRIPCION_VIDEO_MAX);
});

test("videosParaNube devuelve la forma que espera la RPC", () => {
  assert.deepEqual(videosParaNube([{ videoId: A, titulo: "Uno", descripcion: null }]), [
    { video_id: A, titulo: "Uno", descripcion: null },
  ]);
});

test("moverVideo reordena sin mutar y respeta los bordes", () => {
  const original = [video(A), video(B), video(C)];
  const arriba = moverVideo(original, 2, -1);
  assert.deepEqual(
    arriba.map((item) => item.videoId),
    [A, C, B],
  );
  assert.deepEqual(
    original.map((item) => item.videoId),
    [A, B, C],
    "la lista original no cambia",
  );

  assert.deepEqual(moverVideo(original, 0, -1), original);
  assert.deepEqual(moverVideo(original, 2, 1), original);
  assert.deepEqual(moverVideo(original, 9, 1), original);
});

test("agregarVideo respeta el tope y no duplica", () => {
  const dos = [video(A), video(B)];
  assert.deepEqual(
    agregarVideo(dos, video(C)).map((item) => item.videoId),
    [A, B, C],
  );
  assert.deepEqual(agregarVideo(dos, video(A)), dos, "repetido no se agrega");
  assert.deepEqual(agregarVideo(dos, video(D)).length, 3);

  const tres = [video(A), video(B), video(C)];
  assert.deepEqual(agregarVideo(tres, video(D)), tres, "sin lugar no agrega");
});

test("quitarVideo saca sólo esa posición", () => {
  const tres = [video(A), video(B), video(C)];
  assert.deepEqual(
    quitarVideo(tres, 1).map((item) => item.videoId),
    [A, C],
  );
  assert.deepEqual(quitarVideo(tres, -1), tres);
  assert.deepEqual(quitarVideo(tres, 5), tres);
});

test("etiquetaVideo usa el título o cae a 'Video N'", () => {
  assert.equal(etiquetaVideo(video(A, "Cómo funciona"), 0), "Cómo funciona");
  assert.equal(etiquetaVideo(video(A, null), 1), "Video 2");
  assert.equal(etiquetaVideo({ ...video(A), titulo: "   " }, 2), "Video 3");
});

test("videosCambiaron detecta orden, texto y cantidad", () => {
  const base = [video(A, "Uno"), video(B)];
  assert.equal(videosCambiaron(base, [video(A, "Uno"), video(B)]), false);
  assert.equal(videosCambiaron([base[1], base[0]], base), true);
  assert.equal(videosCambiaron([video(A, "Otro"), video(B)], base), true);
  assert.equal(videosCambiaron([video(A, "Uno")], base), true);
  assert.equal(videosCambiaron([], []), false);
});
