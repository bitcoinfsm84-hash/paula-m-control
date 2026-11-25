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
 * GET /api/admin/eventos?negocioId=xxx
 * Lista eventos del negocio (para panel admin)
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const negocioId = url.searchParams.get("negocioId");

  if (!negocioId) {
    return NextResponse.json({ ok: false, error: "negocioId requerido" }, { status: 400 });
  }

  const supabase = await crearSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: "Supabase no configurado" }, { status: 503 });
  }

  try {
    const { data, error } = await supabase
      .from("eventos_promocionales")
      .select(`
        *,
        evento_productos (
          id,
          producto_id,
          precio_promocional,
          productos:productos (id, nombre, categoria, precio_venta, imagen_url, stock_actual)
        )
      `)
      .eq("negocio_id", negocioId)
      .order("creado_en", { ascending: false });

    if (error) {
      console.error("[api/admin/eventos] Error:", error);
      return NextResponse.json({ ok: false, error: error.message }, { status: 200 });
    }

    return NextResponse.json({ ok: true, eventos: data ?? [] });
  } catch (error) {
    console.error("[api/admin/eventos] Error inesperado:", error);
    return NextResponse.json({ ok: false, error: "Error de servidor" }, { status: 200 });
  }
}

/**
 * POST /api/admin/eventos
 * Crea un nuevo evento promocional
 */
export async function POST(request: NextRequest) {
  const supabase = await crearSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: "Supabase no configurado" }, { status: 503 });
  }

  try {
    const body = await request.json();
    const { negocioId, ...eventoData } = body;

    if (!negocioId) {
      return NextResponse.json({ ok: false, error: "negocioId requerido" }, { status: 400 });
    }

    const { productos, ...evento } = eventoData;

    // Validar campos requeridos
    if (!evento.nombre || !evento.tipo || !evento.fecha_inicio || !evento.fecha_fin) {
      return NextResponse.json({ ok: false, error: "Campos requeridos: nombre, tipo, fecha_inicio, fecha_fin" }, { status: 400 });
    }

    // Crear el evento
    const { data: eventoCreado, error: errorEvento } = await supabase
      .from("eventos_promocionales")
      .insert({
        negocio_id: negocioId,
        nombre: evento.nombre,
        slug: evento.nombre.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""),
        tipo: evento.tipo,
        fecha_inicio: evento.fecha_inicio,
        fecha_fin: evento.fecha_fin,
        porcentaje_descuento: evento.porcentaje_descuento ?? null,
        mensaje: evento.mensaje ?? null,
        activo: evento.activo ?? false,
        aprobado: false, // Siempre empieza en borrador
        creado_por: (await supabase.auth.getUser()).data.user?.id,
      })
      .select()
      .single();

    if (errorEvento) {
      console.error("[api/admin/eventos] Error creando evento:", errorEvento);
      return NextResponse.json({ ok: false, error: errorEvento.message }, { status: 200 });
    }

    // Crear productos del evento
    if (eventoData.productos && eventoData.productos.length > 0) {
      const productosEvento = eventoData.productos.map((p: { producto_id: string; precio_promocional?: number | null }) => ({
        evento_id: eventoCreado.id,
        producto_id: p.producto_id,
        precio_promocional: p.precio_promocional ?? null,
      }));

      const { error: errorProductos } = await supabase
        .from("evento_productos")
        .insert(productosEvento);

      if (errorProductos) {
        console.error("[api/admin/eventos] Error creando productos:", errorProductos);
        // No fallamos el evento, solo log
      }
    }

    return NextResponse.json({ ok: true, evento: eventoCreado });
  } catch (error) {
    console.error("[api/admin/eventos] Error inesperado:", error);
    return NextResponse.json({ ok: false, error: "Error de servidor" }, { status: 200 });
  }
}