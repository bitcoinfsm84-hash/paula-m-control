import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

const PLACEHOLDER =
  /placeholder|tu[-_]?proyecto|your[-_]?project|example|changeme|xxx+/i;

interface ConfigSupabase {
  url: string;
  anonKey: string;
  serviceKey: string;
}

function leerConfiguracion(): ConfigSupabase | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

  if (!url || !anonKey || !serviceKey) return null;
  if (PLACEHOLDER.test(url) || PLACEHOLDER.test(anonKey) || PLACEHOLDER.test(serviceKey))
    return null;
  if (anonKey.length < 20 || serviceKey.length < 20) return null;

  try {
    const parseada = new URL(url);
    if (parseada.protocol !== "https:" && parseada.protocol !== "http:")
      return null;
  } catch {
    return null;
  }

  return { url, anonKey, serviceKey };
}

async function crearSupabaseAdmin() {
  const config = leerConfiguracion();
  if (!config) return null;

  return createClient(config.url, config.serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * API pública para leer eventos promocionales activos.
 * Cache de 60 segundos para proteger Egress/Disk IO del plan Free.
 * 
 * GET /api/catalogo/eventos/[slug]
 * Devuelve JSON array con el evento vigente (o [] si no hay)
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const slug = url.pathname.split("/").pop() ?? "default";

  const supabase = await crearSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }

  try {
    const { data, error } = await supabase.rpc(
      "catalogo_eventos_activos",
      { p_negocio_slug: slug }
    );

    if (error) {
      console.error("[api/eventos] Error RPC:", error);
      return NextResponse.json([], { status: 200 });
    }

    return NextResponse.json(data ?? [], {
      headers: {
        // Cache public eventos for 60 seconds to protect Egress/Disk IO
        "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=30",
        "Content-Type": "application/json",
      },
    });
  } catch (error) {
    console.error("[api/eventos] Error inesperado:", error);
    return NextResponse.json([], { status: 200 });
  }
}

// Permitir OPTIONS para CORS si es necesario
export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}