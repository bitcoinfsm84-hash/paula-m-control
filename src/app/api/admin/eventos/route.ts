import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

const PLACEHOLDER =
  /placeholder|tu[-_]?proyecto|your[-_]?project|example|changeme|xxx+/i;

interface ConfigSupabase {
  url: string;
  anonKey: string;
  serviceKey: string;
  userId: string | null;
}

async function leerConfiguracionConAuth(request: NextRequest): Promise<ConfigSupabase | null> {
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

  // Validar JWT del usuario
  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.split(" ")[1];
  
  const adminClient = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  
  const { data: { user } } = await adminClient.auth.getUser(token);
  if (!user) {
    return null;
  }

  return { url, anonKey, serviceKey, userId: user.id };
}

async function crearSupabaseAdmin(request: NextRequest): Promise<{ cliente: SupabaseClient<any, any, any>; userId: string | null } | null> {
  const config = await leerConfiguracionConAuth(request);
  if (!config) return null;

  const cliente = createClient(config.url, config.serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return { cliente, userId: config.userId };
}

/**
 * Helper: validar rol del usuario
 */
async function validarPermisos(cliente: SupabaseClient<any, any, any>, userId: string | null, negocioId: string): Promise<boolean> {
  if (!userId) return false;
  
  const { data: miembro, error } = await cliente
    .from("miembros_negocio")
    .select("rol, negocio_id")
    .eq("usuario_id", userId)
    .eq("negocio_id", negocioId)
    .single();
  
  if (error || !miembro) {
    console.error("[auth] Miembro no encontrado:", error?.message);
    return false;
  }
  const rol = miembro.rol as string;
  return rol === "admin" || rol === "empleado";
}

/**
 * Helper: verificar si el usuario puede cambiar estado (solo admin)
 */
async function validarEstado(cliente: SupabaseClient<any, any, any>, userId: string | null, negocioId: string): Promise<boolean> {
  if (!userId) return false;
  
  const { data: miembro, error } = await cliente
    .from("miembros_negocio")
    .select("rol")
    .eq("usuario_id", userId)
    .eq("negocio_id", negocioId)
    .single();
  
  if (error || !miembro) return false;
  return (miembro.rol as string) === "admin";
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

  const supabase = await crearSupabaseAdmin(request);
  if (!supabase || !supabase.userId) {
    return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 401 });
  }

  // Validar permisos
  const tienePermisos = await validarPermisos(supabase.cliente, supabase.userId, negocioId);
  if (!tienePermisos) {
    return NextResponse.json({ ok: false, error: "No tenés permiso para este negocio" }, { status: 403 });
  }

  try {
    const { data, error } = await supabase.cliente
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
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, eventos: data ?? [] }, {
      headers: {
        // Cache public eventos for 60 seconds to protect Egress/Disk IO
        "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=30",
        "Content-Type": "application/json",
      },
    });
  } catch (error) {
    console.error("[api/admin/eventos] Error inesperado:", error);
    return NextResponse.json({ ok: false, error: "Error de servidor" }, { status: 500 });
  }
}

/**
 * POST /api/admin/eventos
 * Crea un nuevo evento promocional
 */
export async function POST(request: NextRequest) {
  // Parsear body primero
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido" }, { status: 400 });
  }

  const { negocioId, ...eventoData } = body;
  const productos: Array<{ producto_id: string; precio_promocional?: number | null }> = eventoData.productos || [];
  const evento = { ...eventoData };

  if (!negocioId) {
    return NextResponse.json({ ok: false, error: "negocioId requerido" }, { status: 400 });
  }

  const supabase = await crearSupabaseAdmin(request);
  if (!supabase || !supabase.userId) {
    return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 401 });
  }

  // Validar permisos
  const tienePermisos = await validarPermisos(supabase.cliente, supabase.userId, negocioId);
  if (!tienePermisos) {
    return NextResponse.json({ ok: false, error: "No tenés permiso para este negocio" }, { status: 403 });
  }

  // Validar campos requeridos
  if (!evento.nombre || !evento.tipo || !evento.fecha_inicio || !evento.fecha_fin) {
    return NextResponse.json({ ok: false, error: "Campos requeridos: nombre, tipo, fecha_inicio, fecha_fin" }, { status: 400 });
  }

  // Validar porcentaje de descuento
  if (evento.porcentaje_descuento !== undefined && evento.porcentaje_descuento !== null) {
    if (typeof evento.porcentaje_descuento !== "number" || evento.porcentaje_descuento < 0 || evento.porcentaje_descuento > 100) {
      return NextResponse.json({ ok: false, error: "El porcentaje de descuento debe estar entre 0 y 100" }, { status: 400 });
    }
  }

  // Validar precios promocionales
  if (productos && Array.isArray(productos)) {
    for (const p of productos) {
      if (p.precio_promocional !== undefined && p.precio_promocional !== null && p.precio_promocional < 0) {
        return NextResponse.json({ ok: false, error: "El precio promocional no puede ser negativo" }, { status: 400 });
      }
    }
  }

  try {
    // Crear el evento (SIEMPRE en borrador)
    const { data: eventoCreado, error: errorEvento } = await supabase.cliente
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
        activo: false, // SIEMPRE en borrador - requiere aprobación explícita
        aprobado: false, // SIEMPRE en borrador
        creado_por: supabase.userId,
      })
      .select()
      .single();

    if (errorEvento) {
      console.error("[api/admin/eventos] Error creando evento:", errorEvento);
      return NextResponse.json({ ok: false, error: errorEvento.message }, { status: 500 });
    }

    // Crear productos del evento
    if (productos && productos.length > 0) {
      const productosEvento = productos.map((p) => ({
        evento_id: eventoCreado.id,
        producto_id: p.producto_id,
        precio_promocional: p.precio_promocional ?? null,
      }));

      const { error: errorProductos } = await supabase.cliente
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
    return NextResponse.json({ ok: false, error: "Error de servidor" }, { status: 500 });
  }
}