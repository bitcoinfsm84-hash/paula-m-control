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

// GET: Fetch demo catalog (draft mode for Superadmin editing)
// GET with ?public=true: Fetch public demo catalog for /demo
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const isPublic = url.searchParams.get("public") === "true";

  const supabase = await crearSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }

  // For public demo, use the RPC function that only reads published versions
  if (isPublic) {
    const { data, error } = await supabase.rpc("demo_catalogo_publico");
    if (error) {
      // Return empty catalog on error (will fall back to hardcoded in client)
      return NextResponse.json({}, { status: 200 });
    }
    return NextResponse.json(data, {
      headers: {
        // Cache public demo for 60 seconds
        "Cache-Control": "public, max-age=60, s-maxage=60",
      },
    });
  }

  // For Superadmin: fetch draft (latest version, not necessarily published)
  const { data, error } = await supabase
    .from("demo_catalogo")
    .select("*")
    .eq("publicada", false)
    .order("version", { ascending: false })
    .limit(1)
    .single();

  if (error) {
    // Return empty object if no data exists
    return NextResponse.json({});
  }

  return NextResponse.json(data);
}

// PUT: Update demo catalog draft
export async function PUT(request: NextRequest) {
  const supabase = await crearSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }

  const body = await request.json();

  // Upsert the demo catalog (version 1 for draft)
  const { data, error } = await supabase
    .from("demo_catalogo")
    .upsert({
      ...body,
      version: body.version || 1,
      publicada: false,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
}