import { NextResponse } from "next/server";

import { MAX_IMAGEN_BYTES, detectarTipoImagen } from "@/lib/imagenes";

/**
 * Proxy same-origin para fotos de prueba externas (Fase 11).
 *
 * Sólo acepta los hosts declarados en `next.config.mjs`. Si el navegador no
 * puede llegar al CDN (red que bloquea hotlinks), Vercel descarga la imagen y
 * la sirve desde el mismo origen. Nunca acepta URLs arbitrarias (evita SSRF).
 */

const HOSTS_PERMITIDOS = new Set([
  "images.unsplash.com",
]);

const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 5_000;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

class ImagenDemasiadoGrande extends Error {}

function hostPermitido(hostname: string): boolean {
  return HOSTS_PERMITIDOS.has(hostname.toLowerCase());
}

function urlPermitida(url: URL): boolean {
  return url.protocol === "https:" && hostPermitido(url.hostname);
}

async function descargar(
  urlInicial: URL,
  signal: AbortSignal,
): Promise<Response> {
  let actual = urlInicial;

  for (let intento = 0; intento <= MAX_REDIRECTS; intento += 1) {
    const respuesta = await fetch(actual, {
      headers: {
        "User-Agent": "GADUControl-catalogo/1.0",
      },
      redirect: "manual",
      signal,
      next: { revalidate: 86400 },
    });

    if (!REDIRECTS.has(respuesta.status)) return respuesta;

    const location = respuesta.headers.get("location");
    if (!location) throw new Error("redirect_sin_destino");

    const siguiente = new URL(location, actual);
    if (!urlPermitida(siguiente)) throw new Error("redirect_no_permitido");
    actual = siguiente;
  }

  throw new Error("demasiados_redirects");
}

/** Lee el body por chunks y corta antes de superar el límite. */
async function leerConLimite(respuesta: Response): Promise<Uint8Array> {
  const reader = respuesta.body?.getReader();
  if (!reader) throw new Error("sin_body");

  const partes: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      total += value.byteLength;
      if (total > MAX_IMAGEN_BYTES) {
        await reader.cancel();
        throw new ImagenDemasiadoGrande("imagen_grande");
      }
      partes.push(value);
    }
  } catch (error) {
    try {
      await reader.cancel();
    } catch {
      /* el stream ya estaba cerrado */
    }
    throw error;
  }

  const datos = new Uint8Array(total);
  let offset = 0;
  for (const parte of partes) {
    datos.set(parte, offset);
    offset += parte.byteLength;
  }
  return datos;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const valor = searchParams.get("url");

  if (!valor) {
    return NextResponse.json({ error: "Falta el parámetro url." }, { status: 400 });
  }

  let url: URL;
  try {
    url = new URL(valor);
  } catch {
    return NextResponse.json({ error: "URL inválida." }, { status: 400 });
  }

  if (!urlPermitida(url)) {
    return NextResponse.json(
      { error: "Host de imagen no permitido." },
      { status: 400 },
    );
  }

  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), TIMEOUT_MS);

  try {
    const respuesta = await descargar(url, control.signal);

    if (!respuesta.ok) {
      return NextResponse.json(
        { error: "No se pudo descargar la imagen." },
        { status: 502 },
      );
    }

    const tipo = respuesta.headers.get("content-type") ?? "";
    if (!tipo.startsWith("image/")) {
      return NextResponse.json(
        { error: "La respuesta no es una imagen." },
        { status: 502 },
      );
    }

    const declarado = Number(respuesta.headers.get("content-length") ?? "0");
    if (Number.isFinite(declarado) && declarado > MAX_IMAGEN_BYTES) {
      return NextResponse.json(
        { error: "La imagen supera el máximo de 5 MB." },
        { status: 413 },
      );
    }

    const datos = await leerConLimite(respuesta);
    const tipoReal = detectarTipoImagen(datos.slice(0, 12));
    if (!tipoReal) {
      return NextResponse.json(
        { error: "El archivo descargado no es una imagen válida." },
        { status: 502 },
      );
    }

    return new NextResponse(datos.slice().buffer, {
      status: 200,
      headers: {
        "Content-Type": tipoReal,
        "Cache-Control": "public, max-age=86400, s-maxage=86400",
        "X-Content-Type-Options": "nosniff",
        "Content-Length": String(datos.byteLength),
      },
    });
  } catch (error) {
    if (error instanceof ImagenDemasiadoGrande) {
      return NextResponse.json(
        { error: "La imagen supera el máximo de 5 MB." },
        { status: 413 },
      );
    }
    if (control.signal.aborted) {
      return NextResponse.json(
        { error: "La descarga de la imagen tardó demasiado." },
        { status: 504 },
      );
    }
    return NextResponse.json(
      { error: "No se pudo descargar la imagen." },
      { status: 502 },
    );
  } finally {
    clearTimeout(temporizador);
  }
}
