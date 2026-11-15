import { NextResponse } from "next/server";

/**
 * Proxy same-origin para fotos de prueba externas (Fase 11).
 *
 * Sólo acepta los hosts declarados en `next.config.mjs`. Si el navegador no
 * puede llegar al CDN (red que bloquea hotlinks), Vercel descarga la imagen y
 * la sirve desde el mismo origen. Nunca acepta URLs arbitrarias (evita SSRF).
 */

const HOSTS_PERMITIDOS = new Set([
  "picsum.photos",
  "fastly.picsum.photos",
  "images.unsplash.com",
]);

function hostPermitido(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (HOSTS_PERMITIDOS.has(host)) return true;
  return host.endsWith(".picsum.photos");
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

    const datos = await respuesta.arrayBuffer();

    return new NextResponse(datos, {
      status: 200,
      headers: {
        "Content-Type": tipo,
        "Cache-Control": "public, max-age=86400, s-maxage=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "No se pudo descargar la imagen." },
      { status: 502 },
    );
  }
}
