import { getSupabaseClient } from "@/lib/supabase/client";
import { getSupabasePublico } from "@/lib/supabase/publico";
import { parseProducto } from "./catalogoNube.ts";
import {
  normalizarMensajePromo,
  type PromoAdmin,
  type PromoPublica,
} from "./promoRelampago.ts";

export type EstadoPromoPublica =
  | { estado: "ok"; promo: PromoPublica | null }
  | { estado: "no_sql" }
  | { estado: "error"; error: string };

export type EstadoPromosAdmin =
  | { estado: "ok"; promos: PromoAdmin[] }
  | { estado: "no_sql" }
  | { estado: "error"; error: string };

function objeto(valor: unknown): Record<string, unknown> | null {
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : null;
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function esNoSql(error: { code?: string | null; message?: string | null }): boolean {
  const mensaje = String(error.message ?? "").toLowerCase();
  return (
    error.code === "42P01" ||
    error.code === "PGRST202" ||
    error.code === "PGRST205" ||
    mensaje.includes("could not find the table") ||
    mensaje.includes("could not find the function") ||
    mensaje.includes("does not exist")
  );
}

export async function consultarPromoActiva(
  slug: string,
): Promise<EstadoPromoPublica> {
  const cliente = getSupabasePublico();
  if (!cliente) return { estado: "no_sql" };

  try {
    const { data, error } = await cliente.rpc("catalogo_promo_activa", {
      p_slug: slug,
    });
    if (error) {
      return esNoSql(error)
        ? { estado: "no_sql" }
        : { estado: "error", error: error.message };
    }

    const fila = Array.isArray(data) ? data[0] : data;
    const registro = objeto(fila);
    if (!registro) return { estado: "ok", promo: null };

    const producto = parseProducto(registro.producto);
    const terminaEn = texto(registro.termina_en);
    if (!producto || !terminaEn) {
      return { estado: "ok", promo: null };
    }

    return {
      estado: "ok",
      promo: {
        producto,
        terminaEn,
        mensaje: texto(registro.mensaje) ?? "",
      },
    };
  } catch (fallo) {
    return {
      estado: "error",
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

export async function consultarPromosAdmin(
  negocioId: string,
): Promise<EstadoPromosAdmin> {
  const cliente = getSupabaseClient();
  if (!cliente) return { estado: "no_sql" };

  try {
    const { data, error } = await cliente
      .from("promociones_relampago")
      .select("id, negocio_id, producto_id, inicia_en, termina_en, mensaje, activa, orden")
      .eq("negocio_id", negocioId)
      .order("inicia_en", { ascending: true })
      .order("orden", { ascending: true });

    if (error) {
      return esNoSql(error)
        ? { estado: "no_sql" }
        : { estado: "error", error: error.message };
    }

    const promos: PromoAdmin[] = [];
    for (const fila of (data ?? []) as Array<Record<string, unknown>>) {
      const id = texto(fila.id);
      const productoId = texto(fila.producto_id);
      const iniciaEn = texto(fila.inicia_en);
      const terminaEn = texto(fila.termina_en);
      if (!id || !productoId || !iniciaEn || !terminaEn) continue;
      promos.push({
        id,
        negocioId,
        productoId,
        iniciaEn,
        terminaEn,
        mensaje: texto(fila.mensaje) ?? "",
        activa: fila.activa === true,
        orden: Number.isFinite(Number(fila.orden)) ? Number(fila.orden) : 0,
      });
    }
    return { estado: "ok", promos };
  } catch (fallo) {
    return {
      estado: "error",
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

export async function guardarPromo(params: {
  negocioId: string;
  productoId: string;
  iniciaEn: string;
  terminaEn: string;
  mensaje: string;
  activa: boolean;
  dias: number;
  orden: number;
}): Promise<{ ok: boolean; noSql?: boolean; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, noSql: true, error: "Supabase no configurado." };

  const mensaje = normalizarMensajePromo(params.mensaje, params.dias);
  try {
    const { error } = await cliente.from("promociones_relampago").insert({
      negocio_id: params.negocioId,
      producto_id: params.productoId,
      inicia_en: params.iniciaEn,
      termina_en: params.terminaEn,
      mensaje,
      activa: params.activa,
      orden: params.orden,
      actualizado_en: new Date().toISOString(),
    });

    if (error) {
      return esNoSql(error)
        ? { ok: false, noSql: true, error: error.message }
        : { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

export async function apagarPromo(
  promoId: string,
): Promise<{ ok: boolean; noSql?: boolean; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, noSql: true, error: "Supabase no configurado." };

  try {
    const { error } = await cliente
      .from("promociones_relampago")
      .update({ activa: false, actualizado_en: new Date().toISOString() })
      .eq("id", promoId);

    if (error) {
      return esNoSql(error)
        ? { ok: false, noSql: true, error: error.message }
        : { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}

/** Borra la configuración completa: desaparece del editor y de la vidriera. */
export async function eliminarPromo(
  promoId: string,
): Promise<{ ok: boolean; noSql?: boolean; error?: string }> {
  const cliente = getSupabaseClient();
  if (!cliente) return { ok: false, noSql: true, error: "Supabase no configurado." };

  try {
    const { error } = await cliente
      .from("promociones_relampago")
      .delete()
      .eq("id", promoId);

    if (error) {
      return esNoSql(error)
        ? { ok: false, noSql: true, error: error.message }
        : { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (fallo) {
    return {
      ok: false,
      error: fallo instanceof Error ? fallo.message : "Error de red.",
    };
  }
}
