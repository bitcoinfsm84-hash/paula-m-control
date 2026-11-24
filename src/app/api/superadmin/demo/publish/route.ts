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

// POST: Publish the demo catalog (sets publicada=true and increments version)
export async function POST(request: NextRequest) {
  const supabase = await crearSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }

  // First, deactivate all currently published versions
  const { error: deactivateError } = await supabase
    .from("demo_catalogo")
    .update({ publicada: false })
    .eq("publicada", true);

  if (deactivateError) {
    return NextResponse.json({ error: "Error deactivating previous version" }, { status: 500 });
  }

  // Get the latest draft version
  const { data: latestDraft, error: fetchError } = await supabase
    .from("demo_catalogo")
    .select("*")
    .eq("publicada", false)
    .order("version", { ascending: false })
    .limit(1)
    .single();

  if (fetchError || !latestDraft) {
    // Create initial version if no draft exists
    const { data, error } = await supabase
      .from("demo_catalogo")
      .insert({
        version: 1,
        publicada: true,
        negocio: {},
        vendedora: {},
        duena: {},
        promo: {},
        productos: [],
        ventas: [],
        caja: {},
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(data);
  }

  // Increment version and publish
  const newVersion = latestDraft.version + 1;

  const { data, error } = await supabase
    .from("demo_catalogo")
    .insert({
      version: newVersion,
      publicada: true,
      negocio: latestDraft.negocio || {},
      vendedora: latestDraft.vendedora || {},
      duena: latestDraft.duena || {},
      promo: latestDraft.promo || {},
      productos: latestDraft.productos || [],
      ventas: latestDraft.ventas || [],
      caja: latestDraft.caja || {},
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
}