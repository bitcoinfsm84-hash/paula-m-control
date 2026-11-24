/**
 * Parsing seguro de enlaces de YouTube.
 *
 * Acepta las formas habituales (watch, youtu.be, shorts, embed, live, música)
 * y devuelve solo el `videoId` de 11 caracteres. No descarga nada ni confía en
 * la URL original: la landing y el iframe usan siempre una URL canónica.
 */

const ID_VIDEO = /^[A-Za-z0-9_-]{11}$/;

const HOSTS = new Set([
  "youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "youtube-nocookie.com",
]);

export interface EnlaceYouTube {
  videoId: string;
  /** URL canónica `https://www.youtube.com/watch?v=<id>`. */
  url: string;
}

function hostNormalizado(host: string): string {
  return host.toLowerCase().replace(/^www\./, "");
}

/** Extrae el id de una URL de YouTube (o de un id pegado suelto). */
export function extraerVideoId(entrada: string | null | undefined): string | null {
  const texto = String(entrada ?? "").trim();
  if (!texto) return null;
  if (ID_VIDEO.test(texto)) return texto;

  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    return null;
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  const host = hostNormalizado(url.hostname);
  if (!HOSTS.has(host)) return null;

  const partes = url.pathname.split("/").filter(Boolean);
  let candidato: string | null = null;

  if (host === "youtu.be") {
    candidato = partes[0] ?? null;
  } else if (partes[0] === "watch") {
    candidato = url.searchParams.get("v");
  } else if (
    partes[0] === "shorts" ||
    partes[0] === "embed" ||
    partes[0] === "live" ||
    partes[0] === "v"
  ) {
    candidato = partes[1] ?? null;
  }

  return candidato && ID_VIDEO.test(candidato) ? candidato : null;
}

/** Analiza el enlace y devuelve la forma canónica, o `null` si no es válido. */
export function analizarEnlaceYouTube(
  entrada: string | null | undefined,
): EnlaceYouTube | null {
  const videoId = extraerVideoId(entrada);
  return videoId ? { videoId, url: urlCanonicaYouTube(videoId) } : null;
}

export function urlCanonicaYouTube(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export function urlMiniaturaYouTube(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function urlEmbedYouTube(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`;
}
