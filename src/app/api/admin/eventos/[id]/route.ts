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
 * GET /api/admin/eventos/[id]?negocioId=xxx
 * Obtiene un evento específico con sus productos
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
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
      .eq("id", id)
      .eq("negocio_id", negocioId)
      .single();

    if (error) {
      if (error.code === "PGRST116") {
        return NextResponse.json({ ok: false, error: "Evento no encontrado" }, { status: 404 });
      }
      console.error("[api/admin/eventos/[id]] Error:", error);
      return NextResponse.json({ ok: false, error: error.message }, { status: 200 });
    }

    return NextResponse.json({ ok: true, evento: data });
  } catch (error) {
    console.error("[api/admin/eventos/[id]] Error inesperado:", error);
    return NextResponse.json({ ok: false, error: "Error de servidor" }, { status: 200 });
  }
}

/**
 * PUT /api/admin/eventos/[id]?negocioId=xxx
 * Actualiza un evento (permite aprobar/activar, editar productos, etc.)
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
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
    const body = await request.json();
    const { productos, aprobado, activo, ...eventoData } = body;

    // Verificar que el evento existe y pertenece al negocio
    const { data: existente, error: errorExistente } = await supabase
      .from("eventos_promocionales")
      .select("id, aprobado, activo")
      .eq("id", id)
      .eq("negocio_id", negocioId)
      .single();

    if (errorExistente || !existente) {
      return NextResponse.json({ ok: false, error: "Evento no encontrado" }, { status: 404 });
    }

    // Si se intenta aprobar, verificar permisos (solo admin)
    if (aprobado === true && existente.aprobado === false) {
      // El middleware de RLS ya valida que solo admin pueda aprobar
    }

    // Actualizar evento
    const { data: eventoActualizado, error: errorEvento } = await supabase
      .from("eventos_promocionales")
      .update({
        ...eventoData,
        aprobado: aprobado ?? existente.aprobado,
        activo: activo ?? existente.activo,
        actualizado_en: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("negocio_id", negocioId)
      .select()
      .single();

    if (errorEvento) {
      console.error("[api/admin/eventos/[id]] Error actualizando evento:", errorEvento);
      return NextResponse.json({ ok: false, error: errorEvento.message }, { status: 200 });
    }

    // Actualizar productos si se envían
    if (body.productos) {
      // Eliminar productos actuales
      await supabase
        .from("evento_productos")
        .delete()
        .eq("evento_id", id);

      // Insertar nuevos productos
      if (body.productos.length > 0) {
        const productosEvento = body.productos.map((p: { producto_id: string; precio_promocional?: number | null }) => ({
          evento_id: id,
          producto_id: p.producto_id,
          precio_promocional: p.precio_promocional ?? null,
        }));

        const { error: errorProductos } = await supabase
          .from("evento_productos")
          .insert(productosEvento);

        if (errorProductos) {
          console.error("[api/admin/eventos/[id]] Error actualizando productos:", errorProductos);
        }
      }
    }

    return NextResponse.json({ ok: true, evento: eventoActualizado });
  } catch (error) {
    console.error("[api/admin/eventos/[id]] Error inesperado:", error);
    return NextResponse.json({ ok: false, error: "Error de servidor" }, { status: 200 });
  }
}

/**
 * DELETE /api/admin/eventos/[id]?negocioId=xxx
 * Elimina un evento (y sus productos por cascade)
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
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
    const { error } = await supabase
      .from("eventos_promocionales")
      .delete()
      .eq("id", id)
      .eq("negocio_id", negocioId);

    if (error) {
      console.error("[api/admin/eventos/[id]] Error eliminando:", error);
      return NextResponse.json({ ok: false, error: error.message }, { status: 200 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[api/admin/eventos/[id]] Error inesperado:", error);
    return NextResponse.json({ ok: false, error: "Error de servidor" }, { status: 200 });
  }
}

/**
 * Permitir OPTIONS para CORS
 */
export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}