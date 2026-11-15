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

function hostPermitido(hostname: string): boolean {
  return HOSTS_PERMITIDOS.has(hostname.toLowerCase());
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

  if (url.protocol !== "https:" || !hostPermitido(url.hostname)) {
    return NextResponse.json(
      { error: "Host de imagen no permitido." },
      { status: 400 },
    );
  }

  try {
    const respuesta = await fetch(url, {
      headers: {
        "User-Agent": "PaulaMControl-catalogo/1.0",
      },
      redirect: "follow",
      next: { revalidate: 86400 },
    });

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

    const datos = await respuesta.arrayBuffer();
    if (datos.byteLength > MAX_IMAGEN_BYTES) {
      return NextResponse.json(
        { error: "La imagen supera el máximo de 5 MB." },
        { status: 413 },
      );
    }

    const tipoReal = detectarTipoImagen(
      new Uint8Array(datos.slice(0, 12)),
    );
    if (!tipoReal) {
      return NextResponse.json(
        { error: "El archivo descargado no es una imagen válida." },
        { status: 502 },
      );
    }

    return new NextResponse(datos, {
      status: 200,
      headers: {
        "Content-Type": tipoReal,
        "Cache-Control": "public, max-age=86400, s-maxage=86400",
        "X-Content-Type-Options": "nosniff",
        "Content-Length": String(datos.byteLength),
      },
    });
  } catch {
    return NextResponse.json(
      { error: "No se pudo descargar la imagen." },
      { status: 502 },
    );
  }
}
