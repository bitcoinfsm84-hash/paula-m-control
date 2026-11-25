import { NextResponse } from "next/server";

/**
 * Proxy de oEmbed de YouTube (Fase 80).
 *
 * El endpoint público de oEmbed no manda cabeceras CORS, así que el navegador
 * no puede consultarlo directo. Acá solo aceptamos un `videoId` de 11
 * caracteres y armamos la URL del lado del servidor: nunca se pide una URL
 * arbitraria (sin SSRF, mismo criterio que `/api/imagen-remota`).
 *
 * Lo usa el panel de Superadmin para autocompletar el título de cada video;
 * ante cualquier falla el campo se escribe a mano.
 *
 * Respuesta: `{ ok: true, titulo, autor }` o `{ ok: false, error }`.
 */

const ID_VIDEO = /^[A-Za-z0-9_-]{11}$/;

const SIN_CACHE = { "Cache-Control": "no-store" } as const;

function falla(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status, headers: SIN_CACHE });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const videoId = (searchParams.get("videoId") ?? "").trim();

  if (!ID_VIDEO.test(videoId)) {
    return falla("Video inválido.", 400);
  }

  try {
    const destino = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`,
    )}`;

    const respuesta = await fetch(destino, {
      headers: { "User-Agent": "PaulaMControl-landing/1.0" },
      next: { revalidate: 86400 },
    });

    if (!respuesta.ok) {
      return falla("No pudimos leer el título del video.", 502);
    }

    const datos = (await respuesta.json()) as {
      title?: unknown;
      author_name?: unknown;
    };
    const titulo =
      typeof datos.title === "string" ? datos.title.trim().slice(0, 120) : "";

    if (!titulo) {
      return falla("El video no tiene título público.", 502);
    }

    return NextResponse.json(
      {
        ok: true,
        titulo,
        autor:
          typeof datos.author_name === "string"
            ? datos.author_name.trim().slice(0, 120)
            : null,
      },
      {
        headers: {
          "Cache-Control": "public, max-age=86400, s-maxage=86400",
        },
      },
    );
  } catch {
    return falla("No pudimos consultar YouTube.", 502);
  }
}
